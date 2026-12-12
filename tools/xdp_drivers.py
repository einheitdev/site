#!/usr/bin/env python3
"""What XDP each Linux network driver supports, read from kernel source.

The data behind einheit.dev's XDP driver finder
(site/src/pages/xdp-drivers.tsx): for every driver module under
`drivers/net/` of every Linux release from 4.8 (the first with XDP)
to the newest, whether it has native XDP, can be an XDP_REDIRECT
target, has AF_XDP zero-copy and multi-buffer XDP, the `xdp_features`
it declares (6.3 and later), and the devices it covers.

  python3 tools/xdp_drivers.py                 # every release, JSON out
  python3 tools/xdp_drivers.py --tree DIR      # one source tree, printed

The source is a partial clone of the stable tree in
~/.cache/einheit-xdp-finder/linux (GitHub's mirror: kernel.org ignores
`--filter`): each release tag is fetched shallow and blobless, and
checked out sparsely (`drivers/net` and a few headers), so a release
costs a few tens of MB. Each release's result is cached beside it in
`results/<tag>.json`, so a re-run reads only the releases it has not
seen. The output, site/static/data/xdp-drivers.json, holds each
capability's change points per driver, not a matrix.

Read from source, not tested on hardware: a driver "has native XDP"
when its `ndo_bpf` (before 4.15, `ndo_xdp`) handles XDP_SETUP_PROG,
and from 6.3 on, a driver that declares `xdp_features` is taken at its
word. A heuristic can be wrong; tools/tests/test_xdp_drivers.py holds
the spot checks against known facts.
"""
import argparse
import dataclasses
import json
import os
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
DEFAULT_OUT = ROOT / "site" / "static" / "data" / "xdp-drivers.json"
DEFAULT_CACHE = pathlib.Path(
  os.environ.get("XDP_FINDER_CACHE",
                 pathlib.Path.home() / ".cache" / "einheit-xdp-finder"))
# The stable tree's GitHub mirror. git.kernel.org answers a fetch with
# `--filter=blob:none` by sending every blob anyway.
REMOTE = "https://github.com/gregkh/linux.git"
FIRST = (4, 8)
# What a sparse checkout needs: the drivers and the headers that name
# the XDP feature bits.
SPARSE = [
  "/drivers/net/",
  "/include/linux/netdevice.h",
  "/include/net/xdp.h",
  "/include/uapi/linux/netdev.h",
  "/kernel/bpf/devmap.c",
]
# Bumped when the analysis changes, so cached results are not reused.
ANALYSIS_VERSION = 7

# NETDEV_XDP_ACT_* as include/uapi/linux/netdev.h numbers them.
XDP_ACT_BITS = {
  "BASIC": 1,
  "REDIRECT": 2,
  "NDO_XMIT": 4,
  "XSK_ZEROCOPY": 8,
  "HW_OFFLOAD": 16,
  "RX_SG": 32,
  "NDO_XMIT_SG": 64,
}
# Composites some kernels define in terms of the bits above.
XDP_ACT_COMPOSITES = {
  "XSK": ("BASIC", "REDIRECT", "XSK_ZEROCOPY"),
}
CAPS = ("present", "native", "redirect", "xmit", "zc", "rxsg", "xmitsg")

# Names the kernel source does not spell, as vendors sell the parts:
# hand-written, so kept short, and only where the source has no form of
# the name a visitor would type.
ALIASES = {
  "i40e": ["X710", "XXV710", "XL710", "X722"],
  "ice": ["E810", "E823", "E830"],
  "ixgbe": ["X520", "X540", "X550", "X552", "X553", "82599"],
  "igc": ["I225", "I226"],
  "igb": ["I210", "I211", "I350", "I354", "82575", "82576", "82580"],
  "e1000e": ["I217", "I218", "I219", "82574"],
  "r8169": ["RTL8125", "RTL8126", "RTL8127", "RTL8111", "RTL8168",
            "RTL8169"],
  "mlx4_en": ["ConnectX-3", "ConnectX-3 Pro"],
  "mlx5_core": ["ConnectX-4", "ConnectX-5", "ConnectX-6", "ConnectX-7",
                "BlueField", "NVIDIA"],
  "bnxt_en": ["NetXtreme-E", "NetXtreme-C", "BCM57414", "BCM57416",
              "BCM57508"],
  "virtio_net": ["virtio", "KVM", "QEMU"],
  "ena": ["AWS", "Elastic Network Adapter"],
  "gve": ["Google Virtual NIC", "gVNIC"],
  "hv_netvsc": ["Hyper-V", "Azure"],
  "mana": ["Azure", "Microsoft Azure Network Adapter"],
  "stmmac": ["RK3588", "RK3568", "RK3566", "Synopsys DesignWare"],
  "genet": ["bcmgenet", "Raspberry Pi 4", "BCM2711"],
  "macb": ["Raspberry Pi 5", "RP1", "Cadence GEM"],
  "lan78xx": ["Raspberry Pi 3B+", "LAN7800"],
  "smsc95xx": ["Raspberry Pi 3", "LAN9514"],
  "vmxnet3": ["VMware"],
}

def version_key(tag):
  """(major, minor) of a vX.Y tag, or None for anything else."""
  m = re.fullmatch(r"v(\d+)\.(\d+)", tag)
  return (int(m.group(1)), int(m.group(2))) if m else None

def release_tags(ls_remote_output, first=FIRST):
  """The vX.Y release tags from `first` on, oldest first, from the
  output of `git ls-remote --tags`; release candidates and point
  releases are not releases here."""
  keys = set()
  for line in ls_remote_output.splitlines():
    ref = line.split("\t")[-1].removesuffix("^{}")
    k = version_key(ref.removeprefix("refs/tags/"))
    if k and k >= first:
      keys.add(k)
  return [f"v{a}.{b}" for a, b in sorted(keys)]

# --- C and kbuild text -------------------------------------------------

_COMMENT = re.compile(
  r'//[^\n]*|/\*.*?\*/|"(?:\\.|[^"\\\n])*"|\'(?:\\.|[^\'\\\n])*\'',
  re.S)

def strip_comments(src):
  """C source without its comments; string literals are kept."""
  def repl(m):
    s = m.group(0)
    if s.startswith("/"):
      return " " if s.startswith("//") else "\n" * s.count("\n") or " "
    return s
  return _COMMENT.sub(repl, src)

def join_continuations(text):
  """Makefile or Kconfig text with backslash-newlines joined."""
  return re.sub(r"\\\n", " ", text)

@dataclasses.dataclass
class Module:
  """One kernel module a Makefile builds."""
  name: str
  config: str
  directory: pathlib.Path
  objects: list
  extra_configs: list = dataclasses.field(default_factory=list)

_OBJ = re.compile(r"^obj-(?:\$\(CONFIG_(\w+)\)|[ym])\s*[:+]?=\s*(.*)$")
_COMPOSITE = re.compile(
  r"^([\w-]+?)-(?:y|objs|\$\(CONFIG_(\w+)\))\s*[:+]?=\s*(.*)$")

_ASSIGN = re.compile(r"^([A-Za-z_][\w.-]*)\s*([:+?]?)=\s*(.*)$")
_ADDPREFIX = re.compile(r"\$\(addprefix\s+([^,()]*),([^()]*)\)")
_VAR = re.compile(r"\$\(([A-Za-z_][\w.-]*)\)")

def expand(text, variables, depth=4):
  """`text` with `$(name)` and `$(addprefix p,list)` expanded from
  `variables`, as far as `depth` levels; an unknown name is empty."""
  for _ in range(depth):
    new = _VAR.sub(lambda m: variables.get(m.group(1), "")
                   if not m.group(1).startswith("CONFIG_")
                   else m.group(0), text)
    new = _ADDPREFIX.sub(
      lambda m: " ".join(m.group(1).strip() + t
                         for t in m.group(2).split()), new)
    if new == text:
      break
    text = new
  return text

def parse_makefile(text, directory):
  """The modules a kbuild Makefile builds in `directory`.

  `obj-$(CONFIG_X) += foo.o` builds `foo` from `foo.c`, or from the
  objects `foo-y`, `foo-objs` and `foo-$(CONFIG_Y)` list. A directory
  (`obj-y += sub/`) is its own Makefile's business.
  """
  lines = [ln.split("#", 1)[0].strip()
           for ln in join_continuations(text).splitlines()]
  variables = {}
  for ln in lines:
    m = _ASSIGN.match(ln)
    if m:
      prev = variables.get(m.group(1), "") if m.group(2) == "+" else ""
      variables[m.group(1)] = f"{prev} {m.group(3)}"
  lines = [expand(ln, variables) for ln in lines]
  mods = {}
  for ln in lines:
    m = _OBJ.match(ln)
    if not m:
      continue
    for tok in m.group(2).split():
      if tok.endswith(".o") and tok[:-2] not in mods:
        mods[tok[:-2]] = Module(tok[:-2].rsplit("/", 1)[-1],
                                m.group(1) or "", directory, [])
  for ln in lines:
    m = _COMPOSITE.match(ln)
    if not m or m.group(1) not in mods:
      continue
    mod = mods[m.group(1)]
    mod.objects += [t[:-2] for t in m.group(3).split() if t.endswith(".o")]
    if m.group(2) and m.group(2) not in mod.extra_configs:
      mod.extra_configs.append(m.group(2))
  for key, mod in mods.items():
    if not mod.objects:
      mod.objects = [key]
  return list(mods.values())

@dataclasses.dataclass
class KconfigEntry:
  """One `config` symbol: its prompt, help text and dependencies."""
  prompt: str = ""
  help: str = ""
  depends: list = dataclasses.field(default_factory=list)

_SYMBOL = re.compile(r"\b[A-Z][A-Z0-9_]+\b")
_PROMPT = re.compile(
  r'^(?:tristate|bool|boolean|prompt|def_tristate|def_bool)\s+"([^"]*)"')

def parse_kconfig(text):
  """The `config` entries of a Kconfig file, by symbol. `if` blocks add
  their condition to the dependencies of every entry inside."""
  entries = {}
  ifs = []
  cur = None
  help_indent = None
  help_lines = []

  def flush():
    if cur is not None and help_lines:
      cur.help = " ".join(" ".join(help_lines).split())
  for raw in text.expandtabs(8).splitlines():
    stripped = raw.strip()
    indent = len(raw) - len(raw.lstrip())
    if help_indent is not None:
      if not stripped or indent > help_indent:
        if stripped:
          help_lines.append(stripped)
        continue
      flush()
      help_indent = None
      help_lines = []
    if stripped.startswith("#") or not stripped:
      continue
    word = stripped.split()[0]
    if word in ("config", "menuconfig") and len(stripped.split()) > 1:
      cur = entries.setdefault(stripped.split()[1], KconfigEntry())
      cur.depends += [s for cond in ifs for s in _SYMBOL.findall(cond)]
    elif word == "if":
      ifs.append(stripped[2:])
      cur = None
    elif word == "endif":
      if ifs:
        ifs.pop()
      cur = None
    elif word in ("menu", "endmenu", "choice", "endchoice", "source",
                  "comment", "mainmenu"):
      cur = None
    elif cur is not None:
      m = _PROMPT.match(stripped)
      if m and not cur.prompt:
        cur.prompt = m.group(1).strip()
      elif stripped.startswith("depends on"):
        cur.depends += _SYMBOL.findall(stripped[len("depends on"):])
      elif word in ("help", "---help---"):
        help_indent = indent
        help_lines = []
  flush()
  return entries

# --- What a driver supports --------------------------------------------

_NATIVE_HOOK = re.compile(r"\bndo_(?:bpf|xdp)\s*=")
_SETUP_PROG = re.compile(r"\bXDP_SETUP_PROG\b")
_XMIT = re.compile(r"\bndo_xdp_xmit\s*=")
_ZC = re.compile(r"\bXDP_SETUP_XSK_(?:POOL|UMEM)\b")
_REDIRECT_ACTION = re.compile(r"\b(?:xdp_do_redirect|libeth_xdp_\w*)\s*\(")
_FRAGS = re.compile(r"\bxdp_buff_set_frags_flag\s*\(")
_OPS = re.compile(r"\bstruct\s+net_device_ops\s+\w+\s*(?:\[\s*\])?\s*=")
_ACT = re.compile(r"\bNETDEV_XDP_ACT_(\w+)\b")
_ACT_MASK = re.compile(r"\bNETDEV_XDP_ACT_MASK\b")
_LIBETH_FEATURES = re.compile(
  r"\blibeth_xdp_set_features(?:_noredir)?\s*\(((?:[^;()]|\([^;()]*\))*)\)"
  r"\s*;")
_SET_TARGET = re.compile(
  r"\bxdp_features_set_redirect_target(?:_locked)?\s*\(\s*[^,()]+"
  r"(?:\([^()]*\))?\s*,\s*([^)]*)\)")

def declared_features(src):
  """The NETDEV_XDP_ACT_* bits a driver's (comment-free) source sets.

  A bit counts where it is set, not where it is tested or cleared: one
  after `&` or `~` is a test or a clear. `xdp_features_set_redirect_
  target(dev, sg)` sets NDO_XMIT, and NDO_XMIT_SG unless `sg` is false.
  """
  bits = 0
  for m in _ACT.finditer(src):
    i = m.start() - 1
    while i >= 0 and src[i] in " \t\n(":
      i -= 1
    if i >= 0 and src[i] in "&~":
      continue
    for name in XDP_ACT_COMPOSITES.get(m.group(1), (m.group(1),)):
      bits |= XDP_ACT_BITS.get(name, 0)
  for m in _SET_TARGET.finditer(src):
    bits |= XDP_ACT_BITS["NDO_XMIT"]
    if m.group(1).strip() != "false":
      bits |= XDP_ACT_BITS["NDO_XMIT_SG"]
  for m in _LIBETH_FEATURES.finditer(src):
    # Intel's libeth (include/net/libeth/xdp.h): everything it does,
    # and zero-copy when given a third argument, the S/G limit. The
    # _noredir form only holds the redirect target back until the
    # queues exist.
    bits |= sum(XDP_ACT_BITS[n] for n in (
      "BASIC", "REDIRECT", "NDO_XMIT", "RX_SG", "NDO_XMIT_SG"))
    if m.group(1).count(",") >= 2:
      bits |= XDP_ACT_BITS["XSK_ZEROCOPY"]
  return bits

@dataclasses.dataclass
class Caps:
  """What one driver supports in one release."""
  native: bool = False
  redirect: bool = False
  xmit: bool = False
  zc: bool = False
  rxsg: bool = False
  xmitsg: bool = False
  declared: int = 0
  # What the heuristics alone found, kept to compare with `declared`.
  heuristic: dict = dataclasses.field(default_factory=dict)

_REFUSED = re.compile(r"\s*:\s*(?:\{\s*)?return\s+-E[A-Z]+\s*;")

def handles(command, src):
  """Whether `src` handles an XDP command, rather than only naming it
  to refuse it (fec's `case XDP_SETUP_XSK_POOL: return -EOPNOTSUPP;`
  in 6.2)."""
  return any(not _REFUSED.match(src, m.end())
             for m in command.finditer(src))

def detect_caps(src, use_declared=True):
  """What a driver supports, from its comment-free source.

  From 6.3 on a driver that declares `xdp_features` is taken at its
  word (`use_declared`); otherwise, and before 6.3, the source is read:
  native when its `ndo_bpf`/`ndo_xdp` handles XDP_SETUP_PROG, a redirect
  target when it sets `ndo_xdp_xmit`, zero-copy when it handles
  XDP_SETUP_XSK_POOL (XDP_SETUP_XSK_UMEM before 5.10), multi-buffer
  when it marks a buffer as having frags.
  """
  native = bool(_NATIVE_HOOK.search(src) and handles(_SETUP_PROG, src))
  heur = {
    "native": native,
    "redirect": native and bool(_REDIRECT_ACTION.search(src)),
    "xmit": bool(_XMIT.search(src)),
    "zc": native and handles(_ZC, src),
    "rxsg": native and bool(_FRAGS.search(src)),
    "xmitsg": False,
  }
  declared = declared_features(src) if use_declared else 0
  caps = Caps(declared=declared, heuristic=heur)
  if declared:
    b = XDP_ACT_BITS
    caps.native = bool(declared & b["BASIC"])
    caps.redirect = bool(declared & b["REDIRECT"])
    caps.xmit = bool(declared & b["NDO_XMIT"])
    caps.zc = bool(declared & b["XSK_ZEROCOPY"])
    caps.rxsg = bool(declared & b["RX_SG"])
    caps.xmitsg = bool(declared & b["NDO_XMIT_SG"])
  else:
    for k, v in heur.items():
      setattr(caps, k, v)
    if use_declared and not _ACT_MASK.search(src):
      # From 6.3 the kernel redirects only to a device that declares
      # NETDEV_XDP_ACT_NDO_XMIT (kernel/bpf/devmap.c, __xdp_enqueue),
      # so an ndo_xdp_xmit without the declaration is no target (fec in
      # 6.3). A driver that copies its features from its lower devices
      # (bonding, through NETDEV_XDP_ACT_MASK) keeps what it has.
      caps.xmit = caps.xmitsg = False
  return caps

# --- The devices a driver covers ---------------------------------------

_MODEL = re.compile(r"(?<![\w.-])([A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)*"
                    r"|\d{4,5}[A-Za-z]{0,3})(?![\w-])")
_NOT_MODEL = re.compile(
  r"^(?:\d+(?:G|GB|GBE|GBIT|GBPS|M|MB|MBIT|MBPS|K|KB|BASE\w*)"
  r"|\d+-BIT|IPV\d|X86(?:-64)?|ARM\d*|PPC\d*|I2C|IEEE\d*|PCIE?\d*|L\d"
  r"|V\d+|RFC\d+|IEEE802\w*|ISO\w*|\w*BASE-\w+|8021\w*|S390X?|BPF\d*"
  r"|U\d+|PTP\w*|SMBUS\d*|AF\d+|802\d*\w*|E1000|NETIF\w*|USB\d*"
  r"|IOMMU\w*|SR-IOV\w*|SFP\d*|QSFP\d*|PHY\w*|MII\d*|MDIO\w*"
  r"|\w+-\d+-BIT|1588\w*|IA\d+|X\d|N\d|MAC\d|ETH\d+"
  r"|10{3,5}|2500|5000|25000|40000)$")

def model_tokens(text):
  """Part numbers in prose: words with both letters and digits, or four
  or five digits (8125, 82599), less speeds, protocols and buses."""
  out = []
  for m in _MODEL.finditer(text):
    tok = m.group(1)
    if len(tok) < 3 or not re.search(r"\d", tok):
      continue
    if tok[0].isalpha() and not re.search(r"[A-Za-z]", tok):
      continue
    if _NOT_MODEL.match(tok.upper()):
      continue
    out.append(tok)
  return out

_PCI_TABLE = re.compile(
  r"(?:struct\s+pci_device_id\s+\w+\s*\[\s*\w*\s*\]|"
  r"DEFINE_PCI_DEVICE_TABLE\s*\(\s*\w+\s*\))[^=;{]*=\s*\{(.*?)\n\s*\}\s*;",
  re.S)
_OF_COMPAT = re.compile(r'\.compatible\s*=\s*"[\w-]+,([\w.-]+)"')
_DESC = re.compile(r'MODULE_DESCRIPTION\s*\(\s*((?:"(?:\\.|[^"\\])*"\s*)+)\)')
_LINE_COMMENT = re.compile(r"/\*\s*(.*?)\s*\*/|//\s*(.*)$")

def pci_names(src):
  """Names in a driver's PCI ID tables: each entry's comment as written
  (`/* ConnectX-5, PCIe 3.0 */`), and the part numbers in its macros
  (`I40E_DEV_ID_KX_X722` gives X722, `BCM57414` itself)."""
  names = []
  for table in _PCI_TABLE.finditer(src):
    for line in table.group(1).splitlines():
      m = _LINE_COMMENT.search(line)
      if m:
        text = (m.group(1) or m.group(2) or "").strip()
        if 2 < len(text) < 60 and re.search(r"[A-Z0-9]", text):
          names.append(text)
      code = _LINE_COMMENT.sub(" ", line)
      for ident in re.findall(r"\b[A-Za-z_]\w*\b", code):
        if ident.startswith(("PCI_", "pci_")):
          continue
        parts = ident.split("_")
        # A macro's first part is the driver's prefix (I40E_, MLX5_).
        for part in parts[1:] if len(parts) > 2 else parts:
          if (re.search(r"\d", part) and re.search(r"[A-Za-z]", part)
              and len(part) >= 4 and not _NOT_MODEL.match(part.upper())
              and not re.fullmatch(r"0[xX][0-9a-fA-F]+", part)):
            names.append(part)
  return names

def of_names(src):
  """SoC and part names from device-tree compatible strings
  (`rockchip,rk3588-gmac` gives rk3588)."""
  out = []
  for m in _OF_COMPAT.finditer(src):
    for part in re.split(r"[-.]", m.group(1)):
      if re.search(r"\d", part) and re.search(r"[a-z]", part, re.I) \
         and len(part) >= 4 and not _NOT_MODEL.match(part.upper()):
        out.append(part)
  return out

def module_description(src):
  """The module's MODULE_DESCRIPTION, its string pieces joined."""
  m = _DESC.search(src)
  if not m:
    return ""
  parts = re.findall(r'"((?:\\.|[^"\\])*)"', m.group(1))
  return " ".join("".join(parts).split())

def dedupe(names, limit=None):
  """`names` in order, each once, compared without case or spaces."""
  seen = set()
  out = []
  for n in names:
    n = " ".join(n.split()).strip(" ,;.")
    key = re.sub(r"[\s_-]", "", n.lower())
    if n and key not in seen:
      seen.add(key)
      out.append(n)
  return out[:limit] if limit else out

# --- One source tree ---------------------------------------------------

@dataclasses.dataclass
class Driver:
  """One driver module in one release."""
  name: str
  path: str
  caps: Caps
  title: str = ""
  description: str = ""
  names: list = dataclasses.field(default_factory=list)
  glue: list = dataclasses.field(default_factory=list)

def _read(path):
  try:
    return path.read_text(encoding="utf-8", errors="replace")
  except OSError:
    return ""

def tree_version(root):
  """(major, minor) of a kernel tree, from its top Makefile when there
  is one, else None."""
  text = _read(root / "Makefile")
  ver = re.search(r"^VERSION\s*=\s*(\d+)", text, re.M)
  sub = re.search(r"^PATCHLEVEL\s*=\s*(\d+)", text, re.M)
  return (int(ver.group(1)), int(sub.group(1))) if ver and sub else None

def analyze_tree(root, version=None):
  """Every driver module under `root`/drivers/net, by module name.

  `version` (major, minor) says whether declared `xdp_features` exist
  (6.3 and later); None means they are used wherever they are found.
  A module with no `struct net_device_ops` of its own (a platform or
  bus glue such as dwmac-rk) is folded into the driver its Kconfig
  symbol depends on, so a search for the SoC finds that driver; one
  with no such driver (a PHY, a library) is left out.
  """
  root = pathlib.Path(root)
  net = root / "drivers" / "net"
  kconfig = {}
  for path in sorted(net.rglob("Kconfig*")):
    for sym, ent in parse_kconfig(_read(path)).items():
      if sym in kconfig:
        kconfig[sym].depends += ent.depends
      else:
        kconfig[sym] = ent
  modules = []
  for path in sorted(net.rglob("Makefile")):
    modules += parse_makefile(_read(path), path.parent)
  use_declared = version is None or version >= (6, 3)
  by_config = {}
  infos = {}
  for mod in modules:
    files = []
    for obj in mod.objects:
      c = (mod.directory / f"{obj}.c").resolve()
      if c.is_file() and c not in files:
        files.append(c)
    if not files:
      continue
    dirs = {f.parent for f in files}
    headers = sorted(h for d in dirs for h in d.glob("*.h"))
    raw = "\n".join(_read(f) for f in files + headers)
    src = strip_comments(raw)
    caps = detect_caps(src, use_declared)
    # The module's own prompt, and the prompts of the options that add
    # to it where they name a part (mlx5's "ConnectX-4 Ethernet
    # support"), not a feature (i40e's "Data Center Bridging").
    titles = [kconfig[c].prompt for c in [mod.config] + mod.extra_configs
              if c in kconfig and kconfig[c].prompt
              and (c == mod.config or any(
                not re.fullmatch(r"[A-Za-z]+\d", t)
                for t in model_tokens(kconfig[c].prompt)))]
    helps = " ".join(kconfig[c].help for c in [mod.config] + mod.extra_configs
                     if c in kconfig)
    names = (titles + pci_names(raw) + of_names(src) + model_tokens(
      " ".join(titles) + " " + helps))
    desc = module_description(src)
    rel = mod.directory.relative_to(net).as_posix()
    infos[mod.name] = {
      "driver": Driver(mod.name, rel, caps, titles[0] if titles else "",
                       desc, names),
      "ops": bool(_OPS.search(src)),
      "config": mod.config,
    }
    if mod.config:
      by_config.setdefault(mod.config, mod.name)
  drivers = {n: i["driver"] for n, i in infos.items() if i["ops"]}
  for name, info in infos.items():
    if info["ops"]:
      continue
    core = _glue_core(info["config"], kconfig, by_config, infos)
    if core:
      d = drivers[core]
      g = info["driver"]
      d.glue.append(name)
      d.names += [g.title, g.description] + g.names
  for d in drivers.values():
    d.names = dedupe([n for n in d.names if n and n != d.title], 80)
  return drivers

def _glue_core(config, kconfig, by_config, infos, depth=4):
  """The driver a glue module's Kconfig symbol depends on, searched
  breadth first through `depends on` and enclosing `if`s."""
  frontier = [config]
  seen = {config}
  for _ in range(depth):
    nxt = []
    for sym in frontier:
      for dep in kconfig.get(sym, KconfigEntry()).depends:
        if dep in seen:
          continue
        seen.add(dep)
        mod = by_config.get(dep)
        if mod and infos[mod]["ops"]:
          return mod
        nxt.append(dep)
    frontier = nxt
  return None

def tree_result(root, version=None):
  """One tree's drivers as plain data, for the per-release cache."""
  out = {}
  for name, d in sorted(analyze_tree(root, version).items()):
    c = d.caps
    out[name] = {
      "path": d.path,
      "title": d.title,
      "description": d.description,
      "names": d.names,
      "glue": d.glue,
      "caps": {k: getattr(c, k) for k in CAPS if k != "present"},
      "declared": c.declared,
      "heuristic": c.heuristic,
    }
  return out

# --- Every release -----------------------------------------------------

# PCI table comments that are about the table, not a device.
_JUNK_NAME = re.compile(r"sentinel|terminat|last entry|end of (?:the )?"
                        r"(?:list|table)|required", re.I)

def compact(results, tags):
  """The per-release results as change points per driver.

  `results` maps each tag in `tags` to its `tree_result`. A capability
  is a flat list [kernel index, value, ...] of the releases where it
  changes, from an implicit 0 before the first; `x` does the same for
  the declared `xdp_features` bits. Names, title and path are the
  newest release's that has the driver.
  """
  names = sorted({n for r in results.values() for n in r})
  drivers = []
  for name in names:
    series = {k: [] for k in CAPS}
    declared = []
    disagree = []
    last = {k: 0 for k in CAPS}
    last_decl = 0
    newest = None
    all_names = []
    for i, tag in enumerate(tags):
      r = results[tag].get(name)
      vals = dict(r["caps"], present=True) if r else {}
      for k in CAPS:
        v = int(bool(vals.get(k)))
        if v != last[k]:
          series[k] += [i, v]
          last[k] = v
      decl = r["declared"] if r else 0
      if decl != last_decl:
        declared += [i, decl]
        last_decl = decl
      if r:
        newest = r
        all_names += r["names"]
        h = r["heuristic"]
        if r["declared"] and h["native"] != r["caps"]["native"]:
          disagree.append(i)
    entry = {
      "id": name,
      "p": newest["path"],
      "t": newest["title"],
      "n": dedupe([
        n for n in ALIASES.get(name, []) + newest["names"] + all_names
        if not _JUNK_NAME.search(n)], 60),
      "c": {k: v for k, v in series.items() if v},
    }
    if newest["description"]:
      entry["d"] = newest["description"]
    if newest["glue"]:
      entry["g"] = newest["glue"]
    if declared:
      entry["x"] = declared
    if disagree:
      entry["dis"] = disagree
    drivers.append(entry)
  return {
    "kernels": [t.lstrip("v") for t in tags],
    "caps": list(CAPS),
    "xdpFeatureBits": XDP_ACT_BITS,
    "drivers": drivers,
  }

def run(cmd, cwd=None):
  """subprocess.run, checked, its standard output as text."""
  return subprocess.run(cmd, cwd=cwd, check=True, text=True,
                        capture_output=True).stdout

class Source:
  """A partial clone of the stable tree, one release checked out at a
  time. `runner` is `run` in production and a fake in tests."""

  def __init__(self, cache, runner=run, remote=REMOTE):
    self.repo = pathlib.Path(cache) / "linux"
    self.run = runner
    self.remote = remote

  def ensure(self):
    """An empty partial clone with the sparse patterns, made once."""
    if (self.repo / ".git").exists():
      return
    self.repo.mkdir(parents=True, exist_ok=True)
    g = ["git", "-C", str(self.repo)]
    self.run(["git", "init", "-q", str(self.repo)])
    self.run(g + ["remote", "add", "origin", self.remote])
    self.run(g + ["config", "remote.origin.promisor", "true"])
    self.run(g + ["config", "remote.origin.partialclonefilter",
                  "blob:none"])
    self.run(g + ["sparse-checkout", "init", "--no-cone"])
    (self.repo / ".git" / "info" / "sparse-checkout").write_text(
      "\n".join(SPARSE) + "\n")

  def tags(self, first=FIRST):
    """The remote's release tags from `first` on."""
    return release_tags(self.run(
      ["git", "-C", str(self.repo), "ls-remote", "--tags", "origin",
       "v*"]), first)

  def checkout(self, tag):
    """`tag` fetched shallow and blobless and checked out sparsely; the
    blobs it needs are fetched by the checkout, in one batch."""
    g = ["git", "-C", str(self.repo)]
    try:
      self.run(g + ["rev-parse", "--verify", "-q", f"refs/tags/{tag}"])
    except subprocess.CalledProcessError:
      # Not here yet. A tag already fetched is not fetched again: a
      # shallow fetch of it sends its whole tree once more.
      self.run(g + ["fetch", "-q", "--depth=1", "--filter=blob:none",
                    "--no-tags", "origin", "tag", tag])
    self.run(g + ["-c", "advice.detachedHead=false", "checkout", "-q",
                  "--force", tag])
    return self.repo

def collect(source, results_dir, tags, analyze=tree_result, log=print):
  """Each tag's `tree_result`, from the cache in `results_dir` or by
  checking the tag out and reading it."""
  results_dir = pathlib.Path(results_dir)
  results_dir.mkdir(parents=True, exist_ok=True)
  out = {}
  for tag in tags:
    path = results_dir / f"{tag}.json"
    if path.exists():
      cached = json.loads(path.read_text())
      if cached.get("analysis") == ANALYSIS_VERSION:
        out[tag] = cached["drivers"]
        continue
    log(f"xdp_drivers: reading {tag}")
    tree = source.checkout(tag)
    out[tag] = analyze(tree, version_key(tag))
    path.write_text(json.dumps(
      {"analysis": ANALYSIS_VERSION, "drivers": out[tag]}))
  return out

def write_json(data, out):
  """`data` as compact JSON in `out`; returns the size in bytes."""
  out = pathlib.Path(out)
  out.parent.mkdir(parents=True, exist_ok=True)
  text = json.dumps(data, separators=(",", ":"), ensure_ascii=False)
  out.write_text(text + "\n", encoding="utf-8")
  return out.stat().st_size

def main(argv=None):
  """Read every release, or one tree, and write or print the result."""
  ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
  ap.add_argument("--cache", type=pathlib.Path, default=DEFAULT_CACHE,
                  help="The clone and per-release results (default: "
                  "%(default)s)")
  ap.add_argument("--out", type=pathlib.Path, default=DEFAULT_OUT)
  ap.add_argument("--last", help="The newest tag to read, e.g. v7.3 "
                  "(default: the newest release)")
  ap.add_argument("--tree", type=pathlib.Path,
                  help="Read this one source tree and print its drivers")
  ap.add_argument("--driver", action="append",
                  help="With --tree: only this driver (repeatable)")
  args = ap.parse_args(argv)
  if args.tree:
    res = tree_result(args.tree, tree_version(args.tree))
    if args.driver:
      res = {k: v for k, v in res.items() if k in args.driver}
    json.dump(res, sys.stdout, indent=1)
    print()
    return 0
  source = Source(args.cache)
  source.ensure()
  tags = source.tags()
  if args.last:
    tags = [t for t in tags if version_key(t) <= version_key(args.last)]
  results = collect(source, args.cache / "results", tags)
  data = compact(results, tags)
  size = write_json(data, args.out)
  print(f"xdp_drivers: {len(data['drivers'])} drivers, "
        f"{tags[0]} to {tags[-1]}, {size} bytes in {args.out}")
  return 0

if __name__ == "__main__":
  sys.exit(main())
