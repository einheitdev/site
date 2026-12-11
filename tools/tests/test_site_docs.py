"""tools/site_docs.py: what is published, where, how each kind of link
is rewritten for the website, and which f it is built from."""
import json
import subprocess
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import site_docs  # noqa: E402

TAG = "v0.15.1"
BLOB = f"https://github.com/einheitdev/f/blob/{TAG}"
TREE = f"https://github.com/einheitdev/f/tree/{TAG}"

PATHS = ["docs/README.md", "docs/install.md", "docs/performance.md",
         "docs/fwl/README.md", "docs/fwl/01-first-policy.md",
         "docs/howto/forward-a-port.md", "docs/design/README.md",
         "docs/RELEASE_v0.15.0.md", "docs/releasing.md", "CHANGELOG.md"]

FILES = {"docs/img/chart.png", "deploy/kind/kind.yaml", "LICENSE",
         "docs/perf-data/run.json", *PATHS}
DIRS = {"docs", "docs/fwl", "docs/howto", "docs/design", "deploy",
        "deploy/monitoring", "docs/img"}

def linker():
  """A Linker over the PATHS tree, with no filesystem."""
  placed = site_docs.placement(PATHS)
  return site_docs.Linker(placed, lambda p: p in FILES or p in DIRS,
                          lambda p: p in DIRS, ref=TAG)

def test_what_is_published_and_where():
  """Design notes, release notes and the working-on-f documents stay
  off; performance moves to the benchmarks; the changelog joins the
  docs."""
  assert site_docs.placement(PATHS) == {
    "docs/README.md": "docs/README.md",
    "docs/install.md": "docs/install.md",
    "docs/performance.md": "benchmarks/performance.md",
    "docs/fwl/README.md": "docs/fwl/README.md",
    "docs/fwl/01-first-policy.md": "docs/fwl/01-first-policy.md",
    "docs/howto/forward-a-port.md": "docs/howto/forward-a-port.md",
    "CHANGELOG.md": "docs/changelog.md",
  }

def test_routes():
  """A README is its directory's page; number prefixes are kept."""
  r = site_docs.route
  assert r("docs/README.md") == "/docs/"
  assert r("docs/fwl/README.md") == "/docs/fwl/"
  assert r("docs/fwl/01-first-policy.md") == "/docs/fwl/01-first-policy/"
  assert r("benchmarks/performance.md") == "/benchmarks/performance/"

def test_links_between_published_pages():
  """Within an instance a relative .md link (Docusaurus resolves it);
  into the other instance, the page's route."""
  t = linker().target
  assert t("install.md#apt", "docs/README.md") == "install.md#apt"
  assert t("../install.md", "docs/fwl/01-first-policy.md") == (
    "../install.md")
  assert t("performance.md#cni", "docs/install.md") == (
    "/benchmarks/performance/#cni")
  assert t("install.md", "docs/performance.md") == "/docs/install/"
  assert t("../CHANGELOG.md", "docs/README.md") == "changelog.md"
  assert t("docs/install.md", "CHANGELOG.md") == "install.md"

def test_directories():
  """A directory with a README is that page; one without is its
  generated index; one not published is GitHub's tree view."""
  t = linker().target
  assert t("fwl/", "docs/README.md") == "fwl/README.md"
  assert t("howto/", "docs/README.md") == "/docs/howto/"
  assert t("../deploy/monitoring", "docs/install.md") == (
    f"{TREE}/deploy/monitoring")

def test_unpublished_files_go_to_github():
  """Source files and excluded documents keep working, on GitHub."""
  t = linker().target
  assert t("../deploy/kind/kind.yaml", "docs/install.md") == (
    f"{BLOB}/deploy/kind/kind.yaml")
  assert t("RELEASE_v0.15.0.md#known-limits", "docs/README.md") == (
    f"{BLOB}/docs/RELEASE_v0.15.0.md#known-limits")
  assert t("docs/RELEASE_v0.15.0.md", "CHANGELOG.md") == (
    f"{BLOB}/docs/RELEASE_v0.15.0.md")
  assert t("design/", "docs/README.md") == f"{TREE}/docs/design"
  assert t("perf-data/run.json", "docs/performance.md") == (
    f"{BLOB}/docs/perf-data/run.json")

def test_links_to_a_title_name_the_page():
  """The `# ` heading is the page's title on the site and has no id:
  a link to its anchor goes to the page."""
  placed = site_docs.placement(PATHS)
  titles = {"docs/performance.md": "performance"}
  t = site_docs.Linker(placed, lambda p: p in FILES or p in DIRS,
                       lambda p: p in DIRS, titles.get, ref=TAG).target
  assert t("#performance", "docs/performance.md") == "performance.md"
  assert t("performance.md#performance", "docs/install.md") == (
    "/benchmarks/performance/")
  assert t("#other", "docs/performance.md") == "#other"
  assert site_docs.title_anchor("```\n# no\n```\n# Per-form ance\n") == (
    "per-form-ance")

def test_images_are_beside_the_page():
  """docs/img is copied into each instance."""
  t = linker().target
  assert t("img/chart.png", "docs/performance.md") == "img/chart.png"
  assert t("../img/chart.png", "docs/fwl/01-first-policy.md") == (
    "../img/chart.png")

def test_left_alone():
  """External links, anchors, absolute paths and broken links (which
  f's ci/check_links.py reports) are not touched."""
  t = linker().target
  for link in ("https://x.y/z", "mailto:a@b", "#here", "/abs", "gone.md",
               "../../outside.md"):
    assert t(link, "docs/install.md") == link

def test_page_rewrites_outside_code_only():
  """Fenced blocks and code spans keep their link syntax; the front
  matter points "edit this page" at the file on f's master, where it is
  changed, while links name the release."""
  text = ("# T\n[a](../LICENSE) `[b](../LICENSE)`\n```\n"
          "[c](../LICENSE)\n```\n[d]: ../LICENSE\n")
  got = linker().page(text, "docs/install.md").split("\n")
  assert got[:3] == [
    "---", "custom_edit_url: https://github.com/einheitdev/f/edit/master/"
    "docs/install.md", "---"]
  assert got[4] == f"[a]({BLOB}/LICENSE) `[b](../LICENSE)`"
  assert got[6] == "[c](../LICENSE)"
  assert got[8] == f"[d]: {BLOB}/LICENSE"

def test_a_terminal_session_is_marked_console():
  """A block with no language, or text, that holds a "$ " prompt gets
  the language console, with its indent kept; a block in another
  language, one with no prompt, and prose are left alone."""
  lines = [
    "A $ in prose.",
    "```", "$ fwl check a.fw", "ok", "```",
    "  ```text", "  $ fwl test tests/", "  PASS", "  ```",
    "```sh", "$ make", "```",
    "```", "PASS  ssh.pkt", "costs $ 5", "```",
    "~~~", "$ ls", "~~~",
  ]
  got = site_docs.sessions(lines)
  assert got[1] == "```console"
  assert got[5] == "  ```console"
  assert got[9] == "```sh"
  assert got[12] == "```"
  assert got[16] == "~~~console"
  changed = [i for i, (a, b) in enumerate(zip(lines, got)) if a != b]
  assert changed == [1, 5, 16]

def test_a_page_marks_its_sessions():
  """page() applies it, and still leaves fenced lines unrewritten."""
  text = "# T\n```\n$ cat [x](../LICENSE)\n```\n"
  got = linker().page(text, "docs/install.md").split("\n")
  assert got[4:7] == ["```console", "$ cat [x](../LICENSE)", "```"]

def test_the_docs_landing_page_has_a_description():
  """The landing page gets a description in its front matter, quoted
  for YAML; a page without one keeps Docusaurus's own."""
  got = linker().page("# f: documentation\n", "docs/README.md").split("\n")
  assert got[0] == "---" and got[3] == "---"
  assert got[2].startswith('description: "The documentation of einheit f')
  other = linker().page("# I\n", "docs/install.md").split("\n")
  assert other[2] == "---"

def test_generate(tmp_path):
  """A small tree end to end: pages, images (served from /img/f/ too)
  and the overlay written, version.json naming the release, a stale
  file from the last run gone."""
  root = tmp_path / "f"
  (root / "docs" / "img").mkdir(parents=True)
  (root / "docs" / "README.md").write_text(
    "# D\n[p](performance.md) [l](../LICENSE)\n")
  (root / "docs" / "performance.md").write_text(
    "# P\n![c](img/c.png)\n")
  (root / "docs" / "img" / "c.png").write_bytes(b"png")
  (root / "docs" / "img" / "make.py").write_text("")
  (root / "CHANGELOG.md").write_text("# Changelog\n")
  (root / "LICENSE").write_text("")
  site = tmp_path / "site"
  (site / "benchmarks").mkdir(parents=True)
  (site / "benchmarks" / "index.mdx").write_text("# B\n")
  out = tmp_path / "out"
  (out / "docs").mkdir(parents=True)
  (out / "docs" / "stale.md").write_text("")
  site_docs.generate(root, out, site, TAG, "abc123")
  got = sorted(p.relative_to(out).as_posix()
               for p in out.rglob("*") if p.is_file())
  assert got == ["benchmarks/img/c-dark.png", "benchmarks/img/c.png",
                 "benchmarks/index.mdx", "benchmarks/performance.md",
                 "docs/README.md", "docs/changelog.md",
                 "docs/img/c-dark.png", "docs/img/c.png",
                 "static/img/f/c-dark.png", "static/img/f/c.png",
                 "static/version.json"]
  readme = (out / "docs" / "README.md").read_text()
  assert "[p](/benchmarks/performance/)" in readme
  assert f"[l]({BLOB}/LICENSE)" in readme
  assert "![c](img/c.png)" in (
    out / "benchmarks" / "performance.md").read_text()
  assert json.loads((out / "static" / "version.json").read_text()) == {
    "f": TAG, "commit": "abc123"}

def chart_tree(tmp_path):
  """An f with one chart, light and dark, and a site that has drawn
  both again for TAG, with a chart f does not have and a directory for
  another release."""
  root = tmp_path / "f"
  (root / "docs" / "img").mkdir(parents=True)
  (root / "docs" / "performance.md").write_text("# P\n![c](img/c.png)\n")
  (root / "docs" / "img" / "c.png").write_bytes(b"old")
  (root / "docs" / "img" / "c-dark.png").write_bytes(b"old dark")
  site = tmp_path / "site"
  for tag in (TAG, "v0.1.0"):
    (site / "charts" / tag).mkdir(parents=True)
    (site / "charts" / tag / "c.png").write_bytes(tag.encode())
    (site / "charts" / tag / "c-dark.png").write_bytes(tag.encode() + b"d")
  (site / "charts" / TAG / "new.png").write_bytes(b"not f's")
  return root, site

def test_a_chart_drawn_again_for_the_release_stands_in(tmp_path):
  """site/charts/<tag>/ replaces that release's charts wherever they are
  served, both drawings, and adds none of its own."""
  root, site = chart_tree(tmp_path)
  out = tmp_path / "out"
  site_docs.generate(root, out, site, TAG, "abc123")
  for where in ("benchmarks/img", "docs/img", "static/img/f"):
    assert (out / where / "c.png").read_bytes() == TAG.encode()
    assert (out / where / "c-dark.png").read_bytes() == TAG.encode() + b"d"
    assert not (out / where / "new.png").exists()

def test_charts_drawn_for_another_release_are_not_used(tmp_path):
  """A later release brings its own charts: the directory of an earlier
  one is left alone, and named as done with."""
  root, site = chart_tree(tmp_path)
  out = tmp_path / "out"
  site_docs.generate(root, out, site, "v0.99.0", "abc123")
  assert (out / "benchmarks" / "img" / "c.png").read_bytes() == b"old"
  assert (out / "docs" / "img" / "c-dark.png").read_bytes() == b"old dark"
  assert [d.name for d in site_docs.unused_charts(site, "v0.99.0")] == [
    "v0.1.0", TAG]
  assert [d.name for d in site_docs.unused_charts(site, TAG)] == ["v0.1.0"]
  assert site_docs.unused_charts(tmp_path / "nowhere", TAG) == []

def test_a_chart_without_its_dark_drawing_has_the_light_one():
  """A release from before the dark drawings: the light chart stands in
  for its dark one; a dark one f has is kept, and nothing else is
  paired."""
  d = Path("img")
  got = site_docs.with_dark([d / "a.png", d / "b.png", d / "b-dark.png",
                             d / "c.svg"])
  assert got == {"a.png": d / "a.png", "a-dark.png": d / "a.png",
                 "b.png": d / "b.png", "b-dark.png": d / "b-dark.png",
                 "c.svg": d / "c.svg"}

def fake_f(tmp_path):
  """A directory that looks like a checkout of f."""
  root = tmp_path / "f"
  (root / "docs").mkdir(parents=True)
  return root

def never(*args, **kwargs):
  """A fetch or lookup that must not happen."""
  raise AssertionError("not expected")

def test_f_dir_is_used_as_it_is(tmp_path):
  """F_DIR names the checkout; its ref is F_REF, else the release tag it
  is at, else master. Nothing is fetched."""
  root = fake_f(tmp_path)
  env = {"F_DIR": str(root)}
  assert site_docs.resolve_f(None, env, never, never,
                             lambda d: "v0.15.1") == (root, "v0.15.1")
  assert site_docs.resolve_f(None, env, never, never,
                             lambda d: None) == (root, "master")
  assert site_docs.resolve_f(None, {**env, "F_REF": "v0.14.0"}, never,
                             never, lambda d: None) == (root, "v0.14.0")
  assert site_docs.resolve_f(str(root), {}, never, never,
                             lambda d: None) == (root, "master")

def test_f_dir_must_be_a_checkout(tmp_path):
  """A directory without docs/ is refused."""
  with pytest.raises(SystemExit):
    site_docs.resolve_f(str(tmp_path), {}, never, never, never)

def test_by_default_the_latest_release_is_fetched():
  """No F_DIR: the latest release, into .f/."""
  fetched = []
  root, ref = site_docs.resolve_f(
    None, {}, lambda tag, dest: fetched.append((tag, dest)),
    lambda: "v0.15.1", never)
  assert (root, ref) == (site_docs.f_release.DEFAULT_DEST, "v0.15.1")
  assert fetched == [("v0.15.1", site_docs.f_release.DEFAULT_DEST)]

def test_offline_an_existing_release_checkout_is_used(tmp_path,
                                                      monkeypatch, capsys):
  """The fetch fails: the release already in .f/ is built, with a
  warning; with none there it is an error."""
  root = fake_f(tmp_path)
  monkeypatch.setattr(site_docs.f_release, "DEFAULT_DEST", root)

  def offline(*args):
    raise subprocess.CalledProcessError(128, ["git"])
  assert site_docs.resolve_f(None, {}, offline, lambda: "v0.15.1",
                             lambda d: "v0.15.0") == (root, "v0.15.0")
  assert "cannot fetch" in capsys.readouterr().err
  with pytest.raises(SystemExit):
    site_docs.resolve_f(None, {}, offline, lambda: "v0.15.1",
                        lambda d: None)

def f_checkout():
  """A checkout of f to test against (F_DIR, else .f/), or a skip."""
  root = Path(site_docs.os.environ.get("F_DIR")
              or site_docs.f_release.DEFAULT_DEST)
  if not (root / "docs").is_dir():
    pytest.skip("no checkout of f: set F_DIR or run npm run sync")
  return root

def test_the_release_generates():
  """f's real docs/ is found, and nothing excluded is placed."""
  placed = site_docs.placement(site_docs.candidates(f_checkout()))
  assert "docs/README.md" in placed
  assert not any(site_docs.excluded(p) for p in placed)
