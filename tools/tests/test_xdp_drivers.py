"""tools/xdp_drivers.py: the parsers and heuristics on small fixture
trees, and spot checks of the committed data against known facts."""
import json
import subprocess
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import xdp_drivers as xd  # noqa: E402

DATA = xd.DEFAULT_OUT

def test_release_tags():
  """vX.Y from 4.8 on, in version order; rcs, point releases, older
  releases and peeled duplicates are not releases."""
  out = "\n".join([
    "a\trefs/tags/v4.7", "b\trefs/tags/v4.8", "c\trefs/tags/v4.10",
    "d\trefs/tags/v4.9", "e\trefs/tags/v4.9^{}", "f\trefs/tags/v5.0-rc1",
    "g\trefs/tags/v5.0.3", "h\trefs/tags/v10.0"])
  assert xd.release_tags(out) == ["v4.8", "v4.9", "v4.10", "v10.0"]

def test_strip_comments_keeps_strings_and_lines():
  """Comments go; strings and line numbers stay."""
  src = 'a = 1; /* XDP_SETUP_PROG\n */ b = "/* not */"; // XDP\nc;'
  out = xd.strip_comments(src)
  assert "XDP_SETUP_PROG" not in out and "XDP" not in out
  assert '"/* not */"' in out
  assert out.count("\n") == src.count("\n")

def test_parse_makefile():
  """Single-file and composite modules, continuations, and objects
  added by an option."""
  mk = (
    "obj-$(CONFIG_FOO) += foo.o bar.o\n"
    "obj-y += sub/\n"
    "foo-y := main.o \\\n  txrx.o # comment\n"
    "foo-$(CONFIG_FOO_XDP) += xdp.o\n"
    "baz-objs := a.o\n")
  mods = {m.name: m for m in xd.parse_makefile(mk, Path("/d"))}
  assert set(mods) == {"foo", "bar"}
  assert mods["foo"].config == "FOO"
  assert mods["foo"].objects == ["main", "txrx", "xdp"]
  assert mods["foo"].extra_configs == ["FOO_XDP"]
  assert mods["bar"].objects == ["bar"]

def test_parse_makefile_variables():
  """Objects named through a variable or `$(addprefix)`, as enetc and
  mlx5 name theirs."""
  mk = (
    "common-objs := enetc.o enetc_cbdr.o\n"
    "obj-$(CONFIG_FSL_ENETC) += fsl-enetc.o\n"
    "fsl-enetc-y := enetc_pf.o $(common-objs)\n"
    "fsl-enetc-$(CONFIG_X) += $(addprefix en/, xdp.o xsk.o)\n")
  mod = xd.parse_makefile(mk, Path("/d"))[0]
  assert mod.objects == ["enetc_pf", "enetc", "enetc_cbdr", "en/xdp",
                         "en/xsk"]

def test_parse_kconfig():
  """Prompt, help to the dedent, `depends on`, and `if` blocks."""
  kc = (
    "config CORE\n"
    "\ttristate \"Core NIC driver\"\n"
    "\tdepends on PCI && NET\n"
    "\t---help---\n"
    "\t  Supports the ACME X710 and\n"
    "\t  X722.\n"
    "\n"
    "if CORE\n"
    "config GLUE\n"
    "\ttristate \"Glue for RK3588\"\n"
    "\thelp\n"
    "\t  Rockchip.\n"
    "endif\n"
    "config LATER\n"
    "\tbool \"later\"\n")
  e = xd.parse_kconfig(kc)
  assert e["CORE"].prompt == "Core NIC driver"
  assert e["CORE"].help == "Supports the ACME X710 and X722."
  assert e["CORE"].depends == ["PCI", "NET"]
  assert e["GLUE"].depends == ["CORE"]
  assert e["GLUE"].help == "Rockchip."
  assert e["LATER"].depends == []

def test_declared_features_sets_not_tests():
  """A bit set counts; a bit tested or cleared does not."""
  src = (
    "dev->xdp_features = NETDEV_XDP_ACT_BASIC | NETDEV_XDP_ACT_REDIRECT;\n"
    "if (peer->xdp_features & NETDEV_XDP_ACT_NDO_XMIT) x();\n"
    "dev->xdp_features &= ~NETDEV_XDP_ACT_RX_SG;\n")
  assert xd.declared_features(src) == 1 | 2

def test_declared_features_helpers_and_composites():
  """xdp_features_set_redirect_target sets NDO_XMIT, and NDO_XMIT_SG
  unless told false; NETDEV_XDP_ACT_XSK is three bits."""
  assert xd.declared_features(
    "xdp_features_set_redirect_target(dev, false);") == 4
  assert xd.declared_features(
    "xdp_features_set_redirect_target_locked(priv->dev, true);") == 4 | 64
  assert xd.declared_features("v = NETDEV_XDP_ACT_XSK;") == 1 | 2 | 8
  # Intel's libeth helper, as idpf calls it.
  assert xd.declared_features(
    "libeth_xdp_set_features_noredir(vport->netdev, &xmo,\n"
    "  idpf_get_max_tx_bufs(vport->adapter), libeth_xsktmo);") == 127 - 16
  assert xd.declared_features("libeth_xdp_set_features(dev);") == (
    127 - 16 - 8)

NATIVE_SRC = """
static int foo_xdp(struct net_device *dev, struct netdev_bpf *bpf) {
  switch (bpf->command) {
  case XDP_SETUP_PROG: return foo_setup(dev, bpf->prog);
  case XDP_SETUP_XSK_POOL: return foo_xsk(dev, bpf);
  }
}
static const struct net_device_ops foo_ops = {
  .ndo_bpf = foo_xdp,
  .ndo_xdp_xmit = foo_xdp_xmit,
};
void rx(void) { xdp_do_redirect(dev, &xdp, prog); }
"""

def test_detect_caps_heuristic():
  """Native from ndo_bpf with XDP_SETUP_PROG; target from
  ndo_xdp_xmit; zero-copy from XDP_SETUP_XSK_POOL."""
  c = xd.detect_caps(NATIVE_SRC, use_declared=False)
  assert (c.native, c.redirect, c.xmit, c.zc, c.rxsg) == (
    True, True, True, True, False)

def test_detect_caps_undeclared_is_no_target_from_6_3():
  """From 6.3 the kernel redirects only to a device declaring
  NDO_XMIT: ndo_xdp_xmit alone is not enough (fec in 6.3), unless the
  driver copies its features from lower devices (bonding)."""
  c = xd.detect_caps(NATIVE_SRC)
  assert c.native and not c.xmit and c.heuristic["xmit"]
  c = xd.detect_caps(NATIVE_SRC + "val = NETDEV_XDP_ACT_MASK;")
  assert c.xmit

def test_detect_caps_old_ndo_xdp_and_umem():
  """Before 4.15 the hook was ndo_xdp; before 5.10 zero-copy was
  XDP_SETUP_XSK_UMEM."""
  src = (".ndo_xdp = f; case XDP_SETUP_PROG: ; case XDP_SETUP_XSK_UMEM:")
  c = xd.detect_caps(src)
  assert c.native and c.zc and not c.xmit

def test_detect_caps_offload_only_is_not_native():
  """XDP_SETUP_PROG_HW alone is offload, not native XDP."""
  c = xd.detect_caps(".ndo_bpf = f; case XDP_SETUP_PROG_HW: ;")
  assert not c.native

def test_detect_caps_refused_is_not_handled():
  """A command named only to be refused is not supported (fec's
  XDP_SETUP_XSK_POOL in 6.2)."""
  src = NATIVE_SRC.replace("return foo_xsk(dev, bpf);", "return -EOPNOTSUPP;")
  assert not xd.detect_caps(src, use_declared=False).zc

def test_detect_caps_prefers_declared():
  """A declaration wins over the heuristics, which are kept."""
  src = NATIVE_SRC + "\nnetdev->xdp_features = NETDEV_XDP_ACT_BASIC;"
  c = xd.detect_caps(src)
  assert c.native and not c.xmit and not c.zc
  assert c.heuristic["xmit"]
  assert not xd.detect_caps(src, use_declared=False).declared

def test_model_tokens():
  """Part numbers, not speeds, buses or protocols."""
  toks = xd.model_tokens(
    "Supports XL710, ConnectX-5 and 82599 at 10GbE on PCIe and IPv6, "
    "10/100/1000 on RK3588 with 64-bit DMA.")
  assert toks == ["XL710", "ConnectX-5", "82599", "RK3588"]

def test_pci_names():
  """An entry's comment and the part numbers in its macros."""
  src = """
static const struct pci_device_id t[] = {
  { PCI_VDEVICE(MELLANOX, 0x1017) },  /* ConnectX-5, PCIe 3.0 */
  {PCI_VDEVICE(INTEL, I40E_DEV_ID_KX_X722), 0},
  { PCI_VDEVICE(BROADCOM, 0x16d8), .driver_data = BCM57416 },
  /* required last entry */
  { 0, }
};
"""
  assert xd.pci_names(src) == ["ConnectX-5, PCIe 3.0", "X722", "BCM57416"]

def test_of_names():
  """SoC names from device-tree compatibles."""
  src = '{ .compatible = "rockchip,rk3588-gmac", .data = &x },'
  assert xd.of_names(src) == ["rk3588"]

def test_module_description():
  """Its pieces joined."""
  assert xd.module_description(
    'MODULE_DESCRIPTION("Foo " "NIC driver");') == "Foo NIC driver"

def _write(root, rel, text):
  p = root / rel
  p.parent.mkdir(parents=True, exist_ok=True)
  p.write_text(text)

@pytest.fixture
def tree(tmp_path):
  """A drivers/net with a NIC that has XDP, its platform glue, a NIC
  without XDP and a PHY driver."""
  net = "drivers/net/"
  _write(tmp_path, net + "Makefile",
         "obj-$(CONFIG_FOO) += foo/\nobj-$(CONFIG_SLOW) += slow.o\n"
         "obj-$(CONFIG_PHYX) += phyx.o\n")
  _write(tmp_path, net + "Kconfig",
         'config SLOW\n\ttristate "Slow NIC 8125 support"\n'
         'config PHYX\n\ttristate "A PHY"\n'
         'source "drivers/net/foo/Kconfig"\n')
  _write(tmp_path, net + "slow.c",
         "static const struct net_device_ops slow_ops = {};\n")
  _write(tmp_path, net + "phyx.c", "int phy_probe(void) { return 0; }\n")
  _write(tmp_path, net + "foo/Makefile",
         "obj-$(CONFIG_FOO) += foo.o\nfoo-y := main.o\n"
         "foo-$(CONFIG_FOO_XDP) += xdp.o\n"
         "obj-$(CONFIG_FOO_RK) += foo-rk.o\n")
  _write(tmp_path, net + "foo/Kconfig",
         'config FOO\n\ttristate "ACME FooNIC X100 support"\n'
         '\thelp\n\t  The X100 and X200.\n'
         'if FOO\nconfig FOO_RK\n\ttristate "FooNIC on Rockchip"\n'
         'endif\n')
  _write(tmp_path, net + "foo/main.c",
         NATIVE_SRC + '\nMODULE_DESCRIPTION("ACME FooNIC");\n')
  _write(tmp_path, net + "foo/xdp.c",
         "void f(void) { netdev->xdp_features = NETDEV_XDP_ACT_BASIC | "
         "NETDEV_XDP_ACT_RX_SG; }\n")
  _write(tmp_path, net + "foo/foo-rk.c",
         '{ .compatible = "rockchip,rk3588-foo" },\n')
  return tmp_path

def test_analyze_tree(tree):
  """Drivers with their own net_device_ops; the glue folded into its
  driver; the PHY left out; declarations only from 6.3."""
  old = xd.analyze_tree(tree, (6, 1))
  assert set(old) == {"foo", "slow"}
  foo = old["foo"]
  assert foo.caps.native and foo.caps.xmit and foo.caps.zc
  assert foo.glue == ["foo-rk"]
  assert foo.title == "ACME FooNIC X100 support"
  assert foo.description == "ACME FooNIC"
  assert {"X100", "X200", "rk3588", "FooNIC on Rockchip"} <= set(foo.names)
  assert not old["slow"].caps.native
  new = xd.analyze_tree(tree, (6, 3))["foo"]
  assert new.caps.native and new.caps.rxsg and not new.caps.xmit
  assert new.caps.declared == 1 | 32

def test_compact_change_points():
  """Changes only, as [kernel index, value]; the newest names."""
  def r(native, xmit, decl=0, names=("A",)):
    return {"path": "p", "title": "T", "description": "", "glue": [],
            "names": list(names), "declared": decl,
            "caps": {"native": native, "redirect": native, "xmit": xmit,
                     "zc": False, "rxsg": False, "xmitsg": False},
            "heuristic": {"native": native}}
  tags = ["v4.8", "v4.9", "v4.10", "v6.3"]
  results = {"v4.8": {}, "v4.9": {"d": r(True, False)},
             "v4.10": {"d": r(True, True)},
             "v6.3": {"d": r(True, True, 7, ("B",))}}
  data = xd.compact(results, tags)
  d = data["drivers"][0]
  assert data["kernels"] == ["4.8", "4.9", "4.10", "6.3"]
  assert d["c"] == {"present": [1, 1], "native": [1, 1],
                    "redirect": [1, 1], "xmit": [2, 1]}
  assert d["x"] == [3, 7]
  assert d["n"][0] == "B"

class FakeGit:
  """Records commands; answers ls-remote."""

  def __init__(self, have=False):
    self.calls = []
    self.have = have

  def __call__(self, cmd, cwd=None):
    self.calls.append(cmd)
    if "rev-parse" in cmd and not self.have:
      raise subprocess.CalledProcessError(1, cmd)
    if "ls-remote" in cmd:
      return "x\trefs/tags/v4.8\nx\trefs/tags/v6.1\nx\trefs/tags/v6.1-rc1\n"
    return ""

def test_source(tmp_path):
  """A blobless, sparse clone; each tag fetched shallow."""
  git = FakeGit()
  src = xd.Source(tmp_path, runner=git)
  (tmp_path / "linux" / ".git" / "info").mkdir(parents=True)
  src.ensure()
  assert git.calls == []
  assert src.tags() == ["v4.8", "v6.1"]
  src.checkout("v6.1")
  fetch = git.calls[-2]
  assert "--filter=blob:none" in fetch and "--depth=1" in fetch
  assert fetch[-2:] == ["tag", "v6.1"]
  # A tag already here is checked out without a fetch.
  git = FakeGit(have=True)
  xd.Source(tmp_path, runner=git).checkout("v6.1")
  assert not any("fetch" in c for c in git.calls)

def test_source_ensure_makes_the_clone(tmp_path):
  """ensure() makes a promisor remote and the sparse patterns."""
  git = FakeGit()

  def fake(cmd, cwd=None):
    git(cmd)
    if cmd[:2] == ["git", "init"]:
      (Path(cmd[-1]) / ".git" / "info").mkdir(parents=True)
    return ""
  xd.Source(tmp_path, runner=fake).ensure()
  assert any("remote.origin.partialclonefilter" in c for c in git.calls)
  sparse = (tmp_path / "linux/.git/info/sparse-checkout").read_text()
  assert "/drivers/net/" in sparse

def test_collect_uses_the_cache(tmp_path):
  """A tag already read is not checked out again."""
  results = tmp_path / "results"
  results.mkdir()
  (results / "v4.8.json").write_text(json.dumps(
    {"analysis": xd.ANALYSIS_VERSION, "drivers": {"d": 1}}))
  seen = []

  class Src:
    def checkout(self, tag):
      seen.append(tag)
      return tmp_path
  out = xd.collect(Src(), results, ["v4.8", "v4.9"],
                   analyze=lambda tree, ver: {"e": 2}, log=lambda m: None)
  assert seen == ["v4.9"]
  assert out == {"v4.8": {"d": 1}, "v4.9": {"e": 2}}
  assert (results / "v4.9.json").exists()

# --- Spot checks of the committed data ---------------------------------
#
# Each is a fact known from the kernel's history, release notes or the
# drivers' own documentation, checked against what the generator read
# from source. Where a heuristic had to be corrected, the test says so.

@pytest.fixture(scope="module")
def data():
  """The committed site/static/data/xdp-drivers.json."""
  return json.loads(DATA.read_text())

def since(data, driver, cap):
  """The first kernel where `driver` has `cap`, or None."""
  d = next(x for x in data["drivers"] if x["id"] == driver)
  pts = d["c"].get(cap, [])
  for i in range(0, len(pts), 2):
    if pts[i + 1]:
      return data["kernels"][pts[i]]
  return None

def has_now(data, driver, cap):
  """Whether `driver` has `cap` in the newest kernel."""
  d = next(x for x in data["drivers"] if x["id"] == driver)
  pts = d["c"].get(cap, [])
  return bool(pts) and bool(pts[-1])

def test_range(data):
  """From 4.8, the first release with XDP."""
  assert data["kernels"][0] == "4.8"
  assert len(data["drivers"]) > 300

def test_mlx5_native_since_4_9(data):
  """mlx5: native XDP in 4.9, a redirect target, zero-copy."""
  assert since(data, "mlx5_core", "native") == "4.9"
  assert has_now(data, "mlx5_core", "xmit")
  assert has_now(data, "mlx5_core", "zc")

def test_mlx4_native_since_4_8(data):
  """mlx4 was the first driver with XDP, in 4.8."""
  assert since(data, "mlx4_en", "native") == "4.8"

def test_i40e_and_ixgbe(data):
  """Native, redirect targets and AF_XDP zero-copy (i40e first, in
  4.20; ixgbe in 4.20 too)."""
  for drv in ("i40e", "ixgbe"):
    assert has_now(data, drv, "native")
    assert has_now(data, drv, "xmit")
    assert has_now(data, drv, "zc")
  assert since(data, "i40e", "native") == "4.13"
  # Corrected from memory to source: i40e's XDP_REDIRECT and
  # ndo_xdp_xmit are in 4.17, not 4.16; ixgbe's XDP is in 4.12, not
  # 4.10 (git grep XDP_SETUP_PROG v4.11 -- .../ixgbe finds nothing).
  assert since(data, "i40e", "xmit") == "4.17"
  assert since(data, "ixgbe", "native") == "4.12"
  assert since(data, "ixgbe", "xmit") == "4.14"
  assert since(data, "i40e", "zc") == "4.20"

def test_virtio_net(data):
  """Native since 4.10, a redirect target since 4.15 (ndo_xdp_xmit is
  not in v4.14's virtio_net.c), zero-copy since 6.13."""
  assert since(data, "virtio_net", "native") == "4.10"
  assert since(data, "virtio_net", "xmit") == "4.15"
  assert since(data, "virtio_net", "zc") == "6.13"
  assert has_now(data, "virtio_net", "native")

def test_r8169_has_no_native_xdp(data):
  """The RTL8125 family (r8169): generic XDP only, in every release."""
  assert since(data, "r8169", "native") is None
  assert since(data, "r8169", "xmit") is None

def test_igc_since_5_13(data):
  """igc: native XDP and redirect in 5.13, zero-copy in 5.14."""
  assert since(data, "igc", "native") == "5.13"
  assert since(data, "igc", "xmit") == "5.13"
  assert since(data, "igc", "zc") == "5.14"

def test_veth(data):
  """veth: native XDP and a redirect target since 4.19."""
  assert since(data, "veth", "native") == "4.19"
  assert since(data, "veth", "xmit") == "4.19"

def test_bnxt(data):
  """bnxt_en: native since 4.11, a redirect target since 5.3."""
  assert since(data, "bnxt_en", "native") == "4.11"
  assert since(data, "bnxt_en", "xmit") == "5.3"

def test_ice(data):
  """ice: native, redirect target and zero-copy since 5.5."""
  assert since(data, "ice", "native") == "5.5"
  assert since(data, "ice", "xmit") == "5.5"
  assert since(data, "ice", "zc") == "5.5"

def test_ena(data):
  """ena: native since 5.6; XDP_REDIRECT and ndo_xdp_xmit since 5.11
  (not 5.9: v5.10's ena_netdev.c has neither)."""
  assert since(data, "ena", "native") == "5.6"
  assert since(data, "ena", "xmit") == "5.11"

def test_mlx4_routes_but_is_no_target(data):
  """mlx4: XDP_REDIRECT on receive since 5.16, never ndo_xdp_xmit."""
  assert since(data, "mlx4_en", "redirect") == "5.16"
  assert since(data, "mlx4_en", "xmit") is None

def test_fec_6_3_has_no_declared_target(data):
  """fec: native since 6.2; in 6.3 it declared no xdp_features, so the
  kernel would not redirect to it; it did again from 6.5. Its 6.2
  XDP_SETUP_XSK_POOL only refused."""
  d = next(x for x in data["drivers"] if x["id"] == "fec")
  k = data["kernels"]
  assert since(data, "fec", "native") == "6.2"
  assert d["c"]["zc"][0] != k.index("6.2")
  pts = d["c"]["xmit"]
  assert [k[pts[i]] for i in range(0, len(pts), 2)][:2] == ["6.2", "6.3"]

def test_stmmac(data):
  """stmmac (Rockchip's dwmac-rk is its glue): native, redirect target
  and zero-copy since 5.13."""
  assert since(data, "stmmac", "native") == "5.13"
  assert since(data, "stmmac", "xmit") == "5.13"
  assert since(data, "stmmac", "zc") == "5.13"
  d = next(x for x in data["drivers"] if x["id"] == "stmmac")
  assert "dwmac-rk" in d["g"]
