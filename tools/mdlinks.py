"""Markdown link syntax, as GitHub reads it, for tools/site_docs.py.

The same patterns and slug rule as einheitdev/f's ci/check_links.py and
ci/release_notes.py, which check f's docs/ as GitHub resolves them. A
copy, so the site does not import code from the f release it builds;
tools/tests/test_mdlinks.py holds them to f's when an f checkout is at
hand (F_DIR).
"""
import re

FENCE = re.compile(r"^\s*(```|~~~)")
INLINE_CODE = re.compile(r"(`+)(.+?)\1")
SCHEME = re.compile(r"^[a-zA-Z][a-zA-Z0-9+.-]*:")
# A link target inside `](...)` or a reference definition, with the
# text around it kept: group 1 is what precedes the target, group 2 the
# target.
INLINE = re.compile(r"(!?\[(?:[^\[\]]|\[[^\]]*\])*\]\(\s*<?)([^)\s>]+)")
REFDEF = re.compile(r"^(\s{0,3}\[[^\]]+\]:\s+<?)(\S+?)(?=>?(?:\s|$))")

def slug(heading):
  """GitHub's anchor for a heading's text: the rendered text lowercased,
  everything but letters, digits, `_`, `-` and spaces dropped, spaces
  made `-`."""
  text = re.sub(r"!?\[([^\]]*)\]\([^)]*\)", r"\1", heading)
  # HTML tags go, but `<table>` inside a code span is text.
  parts = INLINE_CODE.split(text)
  out = []
  i = 0
  while i < len(parts):
    out.append(re.sub(r"<[^>]+>", "", parts[i]).replace("*", ""))
    if i + 2 < len(parts):
      out.append(parts[i + 2])
    i += 3
  text = "".join(out).strip().lower()
  text = re.sub(r"[^\w\- ]", "", text)
  return text.replace(" ", "-")
