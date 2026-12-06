"""tools/mdlinks.py: the same link syntax as f's own checks."""
import importlib.util
import os
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import f_release  # noqa: E402
import mdlinks  # noqa: E402

def test_slug_is_githubs():
  """Code kept, tags and punctuation gone, spaces made dashes."""
  assert mdlinks.slug("f 0.15.0 against `upstream` Cilium") == (
    "f-0150-against-upstream-cilium")
  assert mdlinks.slug("A [link](x.md) and <b>bold</b>") == (
    "a-link-and-bold")

def test_inline_and_refdef_keep_the_text():
  """Group 1 is what precedes the target, group 2 the target."""
  m = mdlinks.INLINE.search("see [a `b[0]`](x.md#y) here")
  assert m.group(2) == "x.md#y"
  m = mdlinks.REFDEF.match("[d]: <../LICENSE>")
  assert (m.group(1), m.group(2)) == ("[d]: <", "../LICENSE")

def load(path):
  """A module of f's ci/, loaded from its file."""
  spec = importlib.util.spec_from_file_location(path.stem, path)
  module = importlib.util.module_from_spec(spec)
  sys.path.insert(0, str(path.parent))
  try:
    spec.loader.exec_module(module)
  finally:
    sys.path.remove(str(path.parent))
  return module

def test_same_as_fs_checks():
  """The patterns are f's: ci/check_links.py's and
  ci/release_notes.py's, in the checkout the site is built from."""
  root = Path(os.environ.get("F_DIR") or f_release.DEFAULT_DEST)
  if not (root / "ci" / "check_links.py").is_file():
    pytest.skip("no checkout of f: set F_DIR or run npm run sync")
  check_links = load(root / "ci" / "check_links.py")
  release_notes = load(root / "ci" / "release_notes.py")
  for ours, theirs in [(mdlinks.FENCE, check_links._FENCE),
                       (mdlinks.INLINE_CODE, check_links._INLINE_CODE),
                       (mdlinks.SCHEME, check_links._SCHEME),
                       (mdlinks.INLINE, release_notes._INLINE),
                       (mdlinks.REFDEF, release_notes._REFDEF)]:
    assert ours.pattern == theirs.pattern
  for heading in ["f 0.15.0 against `upstream` Cilium", "A *b* <i>c</i>",
                  "`<table>` [x](y)", "Ünïcode -- and_under"]:
    assert mdlinks.slug(heading) == check_links.slug(heading)
