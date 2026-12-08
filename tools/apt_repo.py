#!/usr/bin/env python3
"""The APT repository at https://einheit.dev/repo, from every f release.

Run by .github/workflows/pages.yml after the site is built, into the
site's output, so the repository is published with the site:

  APT_GPG_KEY="$(cat secret.asc)" GH_TOKEN=... \
    tools/apt_repo.py --out site/build/repo

Every release of einheitdev/f's `.deb` goes into pool/main, and two
suites index them: `stable`, the releases, and `testing`, the releases
and the pre-releases (a GitHub release marked as one). Each has a
Packages index for each architecture the packages are built for (amd64
today) and a Release file signed with the key in APT_GPG_KEY (an
armored secret key), as Release.gpg and InRelease. Users trust the
public half, site/static/repo/key.gpg, which the site publishes as
/repo/key.gpg. An appliance follows one of the two (f's `einheit-f
update channel`).

Each package's record carries a `Changes` field: its version's section
of the CHANGELOG.md the package ships, so `update check` on a box can
say what a version changes before anything is downloaded, under the
signature of the Release file.

Not an error, so that the site still deploys, and said as a GitHub
warning: APT_GPG_KEY not set, no site/static/repo/key.gpg yet, or no
release with a `.deb`. Each leaves the repository out. An error: a
public key that is not the secret key's, or a tool that fails.
"""
import argparse
import gzip
import io
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile

REPO = pathlib.Path(__file__).resolve().parent.parent
PUBLIC_KEY = REPO / "site" / "static" / "repo" / "key.gpg"
SIGNER = "ci@einheit.dev"
# Whose releases the packages are.
SOURCE = "einheitdev/f"
ORIGIN = "einheit"
LABEL = "f"
SUITE = "stable"
SUITES = ("stable", "testing")
COMPONENT = "main"
# Where the package keeps its changelog, and how much of a section a
# record carries.
CHANGELOG = "./usr/share/doc/f-firewall/changelog"
CHANGES_MOST = 6000

class Skip(Exception):
  """The repository is left out, for the reason given."""

def run(cmd, **kwargs):
  """subprocess.run, checked, with text output captured."""
  return subprocess.run(cmd, check=True, text=True, capture_output=True,
                        **kwargs)

def shown(path):
  """`path` relative to the repository when it is inside it."""
  try:
    return path.relative_to(REPO).as_posix()
  except ValueError:
    return str(path)

def primary_fingerprints(colons):
  """The primary keys' fingerprints in `gpg --with-colons` output: the
  `fpr` record that follows each `pub` or `sec` record."""
  out = []
  primary = False
  for line in colons.splitlines():
    fields = line.split(":")
    if fields[0] in ("pub", "sec"):
      primary = True
    elif fields[0] == "fpr" and primary:
      out.append(fields[9])
      primary = False
    elif fields[0] in ("sub", "ssb"):
      primary = False
  return out

def architectures(archs):
  """The binary-<arch> indices to write for packages of `archs`.

  An `all` package belongs in every index, so it adds none of its own;
  dpkg-scanpackages --arch puts it in each.
  """
  found = sorted({a for a in archs if a != "all"})
  if not found:
    raise Skip("no architecture-specific package")
  return found

def release_options(archs, suite=SUITE):
  """apt-ftparchive's -o options for the Release file."""
  fields = {"Suite": suite, "Codename": suite,
            "Architectures": " ".join(archs), "Components": COMPONENT,
            "Origin": ORIGIN, "Label": LABEL}
  out = []
  for name, value in fields.items():
    out += ["-o", f"APT::FTPArchive::Release::{name}={value}"]
  return out

def download_debs(pool, run=run, download=subprocess.run):
  """Every f release's .deb into `pool`; [(name, pre-release)] of what
  was downloaded. `download` runs each `gh release download`, which may
  fail."""
  listing = run(["gh", "release", "list", "--repo", SOURCE, "--limit",
                 "1000", "--json", "tagName,isPrerelease", "-q",
                 r'.[] | "\(.tagName) \(.isPrerelease)"']).stdout
  pre = {}
  for line in listing.splitlines():
    parts = line.split()
    if parts:
      pre[parts[0]] = len(parts) > 1 and parts[1] == "true"
  pre_debs = {}
  for tag in pre:
    before = set(p.name for p in pool.glob("*.deb"))
    got = download(
      ["gh", "release", "download", tag, "--repo", SOURCE, "--pattern",
       "*.deb", "--dir", str(pool), "--skip-existing"],
      text=True, capture_output=True)
    # gh exits 1 for a release with no .deb (the earliest have none).
    if got.returncode != 0:
      print(f"::notice::{tag}: no .deb downloaded: "
            f"{got.stderr.strip()}")
    for name in set(p.name for p in pool.glob("*.deb")) - before:
      pre_debs[name] = pre[tag]
  return sorted(pre_debs.items())

def changelog_label(version):
  """The CHANGELOG.md section a package version is described in."""
  upstream = version.split(":", 1)[-1].rsplit("-", 1)[0]
  return "Unreleased" if "~" in upstream else upstream

def changelog_section(text, version, most=CHANGES_MOST):
  """`version`'s `## [X.Y.Z]` section of a Keep a Changelog text,
  without its heading and the link references; '' when none."""
  label = changelog_label(version)
  heads = list(re.finditer(r"^## \[([^\]]+)\].*$", text, re.M))
  for i, m in enumerate(heads):
    if m.group(1) != label:
      continue
    end = heads[i + 1].start() if i + 1 < len(heads) else len(text)
    body = text[m.end():end]
    refs = re.search(r"^\[[^\]]+\]:\s", body, re.M)
    body = (body[:refs.start()] if refs else body).strip()
    if len(body) > most:
      cut = body.rfind("\n", 0, most)
      body = body[:cut if cut > 0 else most].rstrip() + "\n\n(cut short)"
    return body
  return ""

def deb_changes(deb, version):
  """The section of the changelog a .deb ships for its own version."""
  tar = subprocess.run(["dpkg-deb", "--fsys-tarfile", str(deb)],
                       capture_output=True, check=False)
  if tar.returncode != 0:
    return ""
  try:
    with tarfile.open(fileobj=io.BytesIO(tar.stdout)) as t:
      member = t.extractfile(CHANGELOG)
      text = member.read().decode("utf-8", "replace") if member else ""
  except (KeyError, tarfile.TarError):
    return ""
  return changelog_section(text, version)

def field_lines(name, text):
  """A multi-line control field: the text on continuation lines, an
  empty line as ' .'."""
  out = [f"{name}:"]
  for line in text.splitlines():
    out.append(" " + line if line.strip() else " .")
  return "\n".join(out)

def stanzas(packages):
  """A Packages text as its records, each a string without the blank
  line."""
  return [s.strip("\n") for s in packages.split("\n\n") if s.strip()]

def stanza_field(stanza, name):
  """One single-line field of a record."""
  m = re.search(rf"^{name}: (.*)$", stanza, re.M)
  return m.group(1).strip() if m else ""

def suite_packages(packages, wanted, changes):
  """The records of a Packages text whose files are in `wanted`, each
  with its `Changes` field when `changes` has one for its file."""
  out = []
  for st in stanzas(packages):
    name = stanza_field(st, "Filename").rsplit("/", 1)[-1]
    if name not in wanted:
      continue
    if changes.get(name):
      st += "\n" + field_lines("Changes", changes[name])
    out.append(st)
  return "\n\n".join(out) + ("\n" if out else "")

def import_key(secret, gnupghome, run=run):
  """Import the armored secret key; its primary fingerprints."""
  env = {**os.environ, "GNUPGHOME": str(gnupghome)}
  run(["gpg", "--batch", "--import"], input=secret, env=env)
  listing = run(["gpg", "--batch", "--with-colons",
                 "--list-secret-keys"], env=env).stdout
  return primary_fingerprints(listing)

def public_fingerprints(path, gnupghome, run=run):
  """The primary fingerprints of a public key file, not imported."""
  env = {**os.environ, "GNUPGHOME": str(gnupghome)}
  listing = run(["gpg", "--batch", "--with-colons", "--import-options",
                 "show-only", "--import", str(path)], env=env).stdout
  return primary_fingerprints(listing)

def build(out, secret, public_key=PUBLIC_KEY, signer=SIGNER, run=run,
          download=download_debs):
  """Write the signed repository into `out`. Raises Skip when it is
  left out."""
  if not secret:
    raise Skip("APT_GPG_KEY is not set")
  if not public_key.exists():
    raise Skip(f"{shown(public_key)} does not exist yet: nobody could "
               f"verify the repository")
  with tempfile.TemporaryDirectory(prefix="apt-gpg-") as home:
    os.chmod(home, 0o700)
    have = import_key(secret, home, run)
    published = public_fingerprints(public_key, home, run)
    if not set(have) & set(published):
      raise RuntimeError(
        f"APT_GPG_KEY ({', '.join(have)}) is not the key in "
        f"{public_key.name} ({', '.join(published)})")
    pool = out / "pool" / COMPONENT
    pool.mkdir(parents=True, exist_ok=True)
    got = [(d, False) if isinstance(d, str) else tuple(d)
           for d in download(pool, run)]
    if not got:
      shutil.rmtree(out / "pool")
      raise Skip("no release has a .deb")
    debs = sorted(name for name, _ in got)
    prerelease = {name for name, pre in got if pre}
    archs = architectures(
      run(["dpkg-deb", "-f", str(pool / d), "Architecture"]).stdout.strip()
      for d in debs)
    changes = {}
    for d in debs:
      version = run(["dpkg-deb", "-f", str(pool / d),
                     "Version"]).stdout.strip()
      changes[d] = deb_changes(pool / d, version)
    members = {"stable": set(debs) - prerelease, "testing": set(debs)}
    env = {**os.environ, "GNUPGHOME": home}
    sign = ["gpg", "--batch", "--yes", "--armor", "--local-user", signer]
    for suite in SUITES:
      dist = out / "dists" / suite
      for arch in archs:
        index = dist / COMPONENT / f"binary-{arch}"
        index.mkdir(parents=True, exist_ok=True)
        scanned = run(["dpkg-scanpackages", "--multiversion", "--arch",
                       arch, f"pool/{COMPONENT}"], cwd=out).stdout
        packages = suite_packages(scanned, members[suite], changes)
        (index / "Packages").write_text(packages, encoding="utf-8")
        with gzip.open(index / "Packages.gz", "wt", encoding="utf-8") as f:
          f.write(packages)
      release = run(["apt-ftparchive", *release_options(archs, suite),
                     "release", "."], cwd=dist).stdout
      (dist / "Release").write_text(release, encoding="utf-8")
      run([*sign, "--detach-sign", "-o", "Release.gpg", "Release"],
          cwd=dist, env=env)
      run([*sign, "--clearsign", "-o", "InRelease", "Release"],
          cwd=dist, env=env)
  return debs, archs

def main(argv=None):
  """Build the repository, or say why it is left out."""
  ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
  ap.add_argument("--out", type=pathlib.Path, required=True,
                  help="Where the repository goes (site/build/repo)")
  ap.add_argument("--public-key", type=pathlib.Path, default=PUBLIC_KEY)
  ap.add_argument("--signer", default=SIGNER)
  args = ap.parse_args(argv)
  try:
    debs, archs = build(args.out, os.environ.get("APT_GPG_KEY", ""),
                        args.public_key.resolve(), args.signer)
  except Skip as e:
    print(f"::warning::APT repository left out: {e}")
    return 0
  print(f"apt_repo: {len(debs)} packages, {', '.join(archs)}, "
        f"signed by {args.signer}")
  return 0

if __name__ == "__main__":
  sys.exit(main())
