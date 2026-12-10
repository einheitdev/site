#!/usr/bin/env python3
"""The website's documentation, generated from a release of f.

f's docs/ is the only copy of its documentation. The website
(site/, Docusaurus) does not keep its own: before every build this
writes a copy of docs/ and CHANGELOG.md, from a checkout of
einheitdev/f at its latest release (tools/f_release.py), into
site/.generated/, which git ignores, with each relative link made to
work on the website:

  a published page       -> the same page on the site (a relative .md
                            link Docusaurus resolves, or the page's
                            route when it is in the other section)
  an image in docs/img   -> the copy beside the page
  anything else in f     -> https://github.com/einheitdev/f/blob/<tag>/
                            (tree/ for a directory), at the release the
                            pages come from

Not published (each link to one goes to GitHub instead): the design
notes, the per-release notes (the changelog is published and links
to them), and the documents about working on f itself. See EXCLUDE.

performance.md and conformance.md are published under /benchmarks/
with the hand-written overview in site/benchmarks/; CHANGELOG.md as
/docs/changelog/. docs/img's images are also served at /img/f/ (the
blog's charts), and /version.json names the release built from. A
chart in site/charts/<tag>/ stands in for that release's chart of the
same name: the same numbers, drawn again in f's current style.

  python3 tools/site_docs.py              # f's latest release, into .f/
  F_DIR=../f python3 tools/site_docs.py   # a local checkout of f
  python3 tools/site_docs.py --f DIR --ref v0.15.1 --out DIR
"""
import argparse
import fnmatch
import pathlib
import posixpath
import re
import shutil
import sys

import json
import os
import subprocess

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import f_release  # noqa: E402
import mdlinks  # noqa: E402

# This repository: the site is in site/.
ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE = ROOT / "site"
GITHUB = "https://github.com/einheitdev/f"
# Where "edit this page" goes: f's master, where changes are made.
EDIT_REF = "master"
# The ref of a checkout of f that is at no release tag (a local one).
UNRELEASED_REF = "master"

# Under site/: charts drawn again for one release, in a directory named
# by its tag. See redrawn().
CHARTS = "charts"

# A page's description for search engines and link previews, where the
# one Docusaurus takes from its first lines says nothing: the docs'
# landing page opens with the heading "Start here".
DESCRIPTIONS = {
  "docs/README.md": (
    "The documentation of einheit f: the quickstart on kind and the "
    "Kubernetes guide, a host firewall on Debian in ten minutes, the "
    "appliance's first hour, and the FWL guide and reference."),
}

# A fence that opens a block: its indent and marker, then its language.
OPEN_FENCE = re.compile(r"^(\s*(?:```|~~~))\s*(\S*)\s*$")
# A command typed at a prompt, in a fenced block.
PROMPT = re.compile(r"^\s*\$ \S")
# The language the site highlights a terminal session as
# (site/src/components/tokens.ts, consoleGrammar).
SESSION = "console"

# Repository paths (fnmatch patterns) that stay off the site.
EXCLUDE = (
  # Historical design notes, kept in the repository for their
  # reasoning; superseded by the pages that describe what was built.
  "docs/design/*",
  # Each release's notes. The changelog is on the site and links to
  # them on GitHub, where the release pages also carry them.
  "docs/RELEASE_v*.md",
  # About developing f, not using it (docs/README.md, "Working on f").
  "docs/F_DEVELOPMENT_METHODOLOGY.md",
  "docs/releasing.md",
)

# Where a published file goes when not at its own path under docs/,
# relative to the output directory. The first path component is the
# Docusaurus docs instance (docs/ or benchmarks/).
PLACE = {
  "docs/performance.md": "benchmarks/performance.md",
  "docs/conformance.md": "benchmarks/conformance.md",
  "CHANGELOG.md": "docs/changelog.md",
}

# Each instance's URL path on the site.
ROUTES = {"docs": "/docs/", "benchmarks": "/benchmarks/"}

# Hand-written pages copied in as they are: directory under site/ ->
# instance.
OVERLAYS = {"benchmarks": "benchmarks"}

# Where docs/img is served from as well, under the site's static files.
STATIC_IMG = "img/f"

# Image types copied beside the pages; every instance gets them, so a
# page links its image relatively wherever it is published.
IMAGES = (".png", ".svg", ".jpg", ".jpeg", ".gif")

def excluded(path):
  """Whether the repository path `path` stays off the site."""
  return any(fnmatch.fnmatch(path, pat) for pat in EXCLUDE)

def placement(paths):
  """{repository path: output path} for the markdown that is published.

  `paths` are repository-relative posix paths of the candidates:
  docs/**/*.md and CHANGELOG.md.
  """
  out = {}
  for path in paths:
    if excluded(path):
      continue
    if path in PLACE:
      out[path] = PLACE[path]
    elif path.startswith("docs/") and path.endswith(".md"):
      out[path] = path
  return out

def route(output_path):
  """The URL of a published page, from its output path."""
  instance, _, rest = output_path.partition("/")
  rest = rest[:-len(".md")]
  if rest == "README" or rest.endswith("/README"):
    rest = rest[:-len("README")]
  elif rest:
    rest += "/"
  return ROUTES[instance] + rest

def directory_routes(placed):
  """{repository directory: URL} for directories under docs/ whose
  pages are published but which have no README.md: the sidebar gives
  each a generated index at that URL (site/sidebars.ts)."""
  out = {}
  for repo_path, out_path in placed.items():
    directory = posixpath.dirname(repo_path)
    instance = out_path.partition("/")[0]
    if (directory.startswith("docs/") and repo_path == out_path
        and f"{directory}/README.md" not in placed):
      out[directory] = f"{ROUTES[instance]}{directory[len('docs/'):]}/"
  return out

def title_anchor(text):
  """The GitHub anchor of a markdown text's first `# ` heading, or None.

  Docusaurus renders that heading as the page's title, without an id,
  so a link to it has to name the page instead.
  """
  fenced = False
  for line in text.split("\n"):
    if mdlinks.FENCE.match(line):
      fenced = not fenced
    elif not fenced and line.startswith("# "):
      return mdlinks.slug(line[2:].strip())
  return None

class Linker:
  """Rewrites the links of published pages for the site."""

  def __init__(self, placed, exists, is_dir, title=lambda path: None,
               github=GITHUB, ref=UNRELEASED_REF):
    """`placed` is placement()'s map; `exists` and `is_dir` answer for
    a repository path, and `title` gives a published page's
    title_anchor() (injected so tests need no tree); `ref` is the tag
    of the release the pages are from, which links into f name."""
    self.placed = placed
    self.title = title
    self.dirs = directory_routes(placed)
    self.exists = exists
    self.is_dir = is_dir
    self.blob = f"{github}/blob/{ref}"
    self.tree = f"{github}/tree/{ref}"

  def target(self, link, source):
    """`link`, found in the repository file `source`, as the published
    copy of `source` must say it."""
    if link.startswith("#") and link[1:] == self.title(source):
      return posixpath.basename(self.placed[source])
    if (mdlinks.SCHEME.match(link) or link.startswith("//")
        or link.startswith("#") or link.startswith("/")):
      return link
    where, sep, frag = link.partition("#")
    path = posixpath.normpath(
      posixpath.join(posixpath.dirname(source), where))
    if path == ".." or path.startswith("../"):
      return link
    here = self.placed[source]
    if self.is_dir(path):
      if f"{path}/README.md" in self.placed:
        path = f"{path}/README.md"
      elif path in self.dirs:
        return self.dirs[path] + sep + frag
      else:
        return f"{self.tree}/{path}" + sep + frag
    if path in self.placed:
      if frag and frag == self.title(path):
        sep = frag = ""
      there = self.placed[path]
      if there.partition("/")[0] == here.partition("/")[0]:
        rel = posixpath.relpath(there, posixpath.dirname(here))
        return rel + sep + frag
      return route(there) + sep + frag
    if (path.startswith("docs/img/") and path.endswith(IMAGES)
        and self.exists(path)):
      instance = here.partition("/")[0]
      copy = f"{instance}/img/{path[len('docs/img/'):]}"
      return posixpath.relpath(copy, posixpath.dirname(here)) + sep + frag
    if self.exists(path):
      return f"{self.blob}/{path}" + sep + frag
    return link

  def line(self, text, source):
    """One line outside code with every link target rewritten."""
    spans = []

    def mask(m):
      spans.append(m.group(0))
      return f"\0{len(spans) - 1}\0"

    def sub(m):
      return m.group(1) + self.target(m.group(2), source)
    text = mdlinks.INLINE_CODE.sub(mask, text)
    text = mdlinks.INLINE.sub(sub, text)
    text = mdlinks.REFDEF.sub(sub, text)
    return re.sub("\0(\\d+)\0", lambda m: spans[int(m.group(1))], text)

  def page(self, text, source):
    """A published page's text: front matter that points "edit this
    page" at the real file, then the text with its links rewritten.
    Fenced code is left as it is."""
    out = ["---", f"custom_edit_url: {GITHUB}/edit/{EDIT_REF}/{source}"]
    if source in DESCRIPTIONS:
      out.append(f"description: {json.dumps(DESCRIPTIONS[source])}")
    out.append("---")
    fenced = False
    for line in sessions(text.split("\n")):
      if mdlinks.FENCE.match(line):
        fenced = not fenced
        out.append(line)
        continue
      out.append(line if fenced else self.line(line, source))
    return "\n".join(out)

def sessions(lines):
  """`lines` with each terminal session's fence marked `console`.

  f's docs show a session as a fenced block with no language, or as
  `text`: commands typed at a "$ " prompt, each with its output. The
  site highlights the language `console` (the commands apart from what
  they print), so a block of either kind that holds a prompt line gets
  it. Every other block is left as it is.
  """
  out = list(lines)
  opened = None
  for i, line in enumerate(lines):
    m = OPEN_FENCE.match(line)
    if opened is None:
      if m:
        opened = (i, m)
      continue
    if not mdlinks.FENCE.match(line):
      continue
    at, first = opened
    opened = None
    if first.group(2) in ("", "text") and any(
        PROMPT.match(body) for body in lines[at + 1:i]):
      out[at] = f"{first.group(1)}{SESSION}"
  return out

def candidates(root):
  """Repository-relative paths of the markdown that may be published."""
  paths = [p.relative_to(root).as_posix()
           for p in sorted((root / "docs").rglob("*.md"))]
  if (root / "CHANGELOG.md").exists():
    paths.append("CHANGELOG.md")
  return paths

def with_dark(images):
  """{name: file} for docs/img's charts, each with its dark drawing.

  f draws each chart twice, `<name>.png` and `<name>-dark.png`, and the
  site shows the one for the reader's theme. A release from before the
  dark drawings has only the light one, which then stands in for it.
  """
  out = {p.name: p for p in images}
  for name, path in list(out.items()):
    if name.endswith(".png") and not name.endswith("-dark.png"):
      dark = name[:-len(".png")] + "-dark.png"
      if dark not in out:
        out[dark] = path
  return out

def redrawn(images, site, ref):
  """{name: file} of the charts in site/charts/<ref>/ that stand in for
  the release's own, of `images` ({name: file}, docs/img's).

  f draws its charts with its numbers, so a release's charts are that
  release's. When f changes only how they are drawn (the house style
  for plots, after 0.16.0), site/charts/<tag>/ holds the same charts
  drawn again from the same numbers, and the site shows those for that
  release and no other: a later release brings its own. A file there
  that the release has no chart for is not added.
  """
  src = site / CHARTS / ref
  if not src.is_dir():
    return {}
  return {name: src / name for name in images if (src / name).is_file()}

def unused_charts(site, ref):
  """The directories of site/charts/ that are for another release than
  `ref`: done with, to be deleted."""
  src = site / CHARTS
  if not src.is_dir():
    return []
  return sorted(d for d in src.iterdir() if d.is_dir() and d.name != ref)

def generate(root, out, site=SITE, ref=UNRELEASED_REF, commit=None):
  """Write the site's generated pages for f's tree at `root` into `out`,
  replacing what was there, with the overlays from `site`. `ref` is the
  release tag the tree is at (links into f name it, and version.json
  records it) and `commit` its commit. Returns the {repository path:
  output path} map of what was published."""
  placed = placement(candidates(root))
  titles = {p: title_anchor((root / p).read_text(encoding="utf-8"))
            for p in placed}
  linker = Linker(placed, lambda p: (root / p).exists(),
                  lambda p: (root / p).is_dir(), titles.get, ref=ref)
  if out.exists():
    shutil.rmtree(out)
  for repo_path, out_path in placed.items():
    text = (root / repo_path).read_text(encoding="utf-8")
    dest = out / out_path
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(linker.page(text, repo_path), encoding="utf-8")
  images = with_dark(p for p in sorted((root / "docs" / "img").glob("*"))
                     if p.suffix in IMAGES)
  images.update(redrawn(images, site, ref))
  for directory in [*(out / i / "img" for i in ROUTES),
                    out / "static" / STATIC_IMG]:
    directory.mkdir(parents=True, exist_ok=True)
    for name, image in images.items():
      shutil.copyfile(image, directory / name)
  for site_dir, instance in OVERLAYS.items():
    src = site / site_dir
    if src.is_dir():
      shutil.copytree(src, out / instance, dirs_exist_ok=True)
  (out / "static" / "version.json").write_text(
    json.dumps({"f": ref, "commit": commit}) + "\n", encoding="utf-8")
  return placed

def head_commit(root, run=f_release.run):
  """The commit the checkout at `root` is at, or None."""
  try:
    return run(["git", "-C", str(root), "rev-parse", "HEAD"]).stdout.strip()
  except (subprocess.CalledProcessError, FileNotFoundError):
    return None

def resolve_f(arg, env=os.environ, fetch=f_release.fetch,
              latest=f_release.latest_tag, tag_of=f_release.checkout_tag):
  """(f's tree, its ref) to build from.

  `arg` (--f) or F_DIR names a checkout; its ref is F_REF, else the
  release tag it is at, else UNRELEASED_REF. Without either, f's latest
  release is cloned into .f/ (kept when it is there already); offline,
  an existing .f/ is used as it is, with a warning.
  """
  given = arg or env.get("F_DIR")
  if given:
    root = pathlib.Path(given).resolve()
    if not (root / "docs").is_dir():
      raise SystemExit(f"site_docs: {root} is not a checkout of f")
    return root, env.get("F_REF") or tag_of(root) or UNRELEASED_REF
  root = f_release.DEFAULT_DEST
  try:
    tag = env.get("F_REF") or latest()
    fetch(tag, root)
  except (subprocess.CalledProcessError, SystemExit) as e:
    have = tag_of(root) if (root / "docs").is_dir() else None
    if not have:
      raise SystemExit(f"site_docs: cannot fetch f's latest release: {e}")
    print(f"site_docs: cannot fetch f's latest release ({e}); using "
          f"{have} in {root}", file=sys.stderr)
    return root, have
  return root, tag

def main(argv=None):
  """Generate the site's documentation."""
  ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
  ap.add_argument("--f", dest="f_dir", default=None,
                  help="A checkout of f (default: F_DIR, else f's latest "
                       "release fetched into .f/)")
  ap.add_argument("--ref", default=None,
                  help="The ref links into f name (default: F_REF, else "
                       "the checkout's release tag)")
  ap.add_argument("--out", type=pathlib.Path, default=SITE / ".generated")
  args = ap.parse_args(argv)
  env = dict(os.environ)
  if args.ref:
    env["F_REF"] = args.ref
  root, ref = resolve_f(args.f_dir, env)
  placed = generate(root, args.out, SITE, ref, head_commit(root))
  print(f"site_docs: {len(placed)} pages from f {ref} ({root}) into "
        f"{args.out}")
  for d in unused_charts(SITE, ref):
    print(f"site_docs: {d} is for another release than {ref} and is not "
          "used: delete it", file=sys.stderr)
  return 0

if __name__ == "__main__":
  sys.exit(main())
