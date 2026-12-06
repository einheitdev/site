#!/usr/bin/env python3
"""The f release the site is built from, and a checkout of it.

einheit.dev documents f's latest release, not its master: the docs,
the changelog, the install commands and the charts all come from a
checkout of einheitdev/f at that release's tag.

  python3 tools/f_release.py latest          # print the tag, vX.Y.Z
  python3 tools/f_release.py fetch           # clone it into .f/
  python3 tools/f_release.py fetch --tag v0.15.1 --dest DIR

The latest release is GitHub's (releases/latest: published, not a
draft or a prerelease), read with GH_TOKEN or GITHUB_TOKEN when set.
When the API cannot be reached, the highest vX.Y.Z tag on the
repository (git ls-remote) stands in for it.
"""
import argparse
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
REPO = "einheitdev/f"
URL = f"https://github.com/{REPO}"
API = f"https://api.github.com/repos/{REPO}/releases/latest"
# Where the site's build looks for f when F_DIR is not set.
DEFAULT_DEST = ROOT / ".f"

_TAG = re.compile(r"^v(\d+)\.(\d+)\.(\d+)$")

def run(cmd, **kwargs):
  """subprocess.run, checked, with text output captured."""
  return subprocess.run(cmd, check=True, text=True, capture_output=True,
                        **kwargs)

def highest_tag(names):
  """The highest vX.Y.Z among `names`, or None. Anything else (a
  prerelease suffix, another prefix) is not a release tag."""
  tags = [(tuple(int(n) for n in m.groups()), name)
          for name in names if (m := _TAG.match(name))]
  return max(tags)[1] if tags else None

def remote_tags(ls_remote_output):
  """The tag names in `git ls-remote --tags` output, peeled ones once."""
  names = set()
  for line in ls_remote_output.splitlines():
    ref = line.split("\t")[-1]
    if ref.startswith("refs/tags/"):
      names.add(ref[len("refs/tags/"):].removesuffix("^{}"))
  return sorted(names)

def api_latest(urlopen=urllib.request.urlopen, env=os.environ):
  """GitHub's latest release of f, its tag name."""
  req = urllib.request.Request(
    API, headers={"Accept": "application/vnd.github+json"})
  token = env.get("GH_TOKEN") or env.get("GITHUB_TOKEN")
  if token:
    req.add_header("Authorization", f"Bearer {token}")
  with urlopen(req, timeout=20) as resp:
    return json.load(resp)["tag_name"]

def latest_tag(urlopen=urllib.request.urlopen, run=run, env=os.environ):
  """The tag of f's latest release: the API's, else the highest tag."""
  try:
    tag = api_latest(urlopen, env)
    if _TAG.match(tag):
      return tag
    print(f"f_release: the latest release's tag {tag!r} is not vX.Y.Z",
          file=sys.stderr)
  except (OSError, ValueError, KeyError) as e:
    print(f"f_release: GitHub's API: {e}; using the tags",
          file=sys.stderr)
  tag = highest_tag(remote_tags(
    run(["git", "ls-remote", "--tags", URL]).stdout))
  if not tag:
    raise SystemExit(f"f_release: {URL} has no vX.Y.Z tag")
  return tag

def checkout_tag(dest, run=run):
  """The release tag the checkout at `dest` is at, or None."""
  try:
    out = run(["git", "-C", str(dest), "describe", "--tags",
               "--exact-match", "HEAD"]).stdout.strip()
  except (subprocess.CalledProcessError, FileNotFoundError):
    return None
  return out if _TAG.match(out) else None

def fetch(tag, dest, run=run):
  """A shallow checkout of f at `tag` in `dest`; kept when it is one
  already. Returns whether it cloned."""
  if (dest / ".git").exists() and checkout_tag(dest, run) == tag:
    return False
  if dest.exists():
    shutil.rmtree(dest)
  dest.parent.mkdir(parents=True, exist_ok=True)
  run(["git", "-c", "advice.detachedHead=false", "clone", "--quiet",
       "--depth", "1", "--branch", tag, URL, str(dest)])
  return True

def main(argv=None):
  """Print the latest release, or fetch a checkout of it."""
  ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
  sub = ap.add_subparsers(dest="cmd", required=True)
  sub.add_parser("latest", help="Print the latest release's tag")
  fp = sub.add_parser("fetch", help="Clone f at a release")
  fp.add_argument("--tag", help="Default: the latest release")
  fp.add_argument("--dest", type=pathlib.Path, default=DEFAULT_DEST)
  args = ap.parse_args(argv)
  if args.cmd == "latest":
    print(latest_tag())
    return 0
  tag = args.tag or latest_tag()
  cloned = fetch(tag, args.dest)
  print(f"f_release: f {tag} {'cloned into' if cloned else 'at'} "
        f"{args.dest}")
  return 0

if __name__ == "__main__":
  sys.exit(main())
