"""Builds einheit.dev's social cards: the default and one per blog post.

A card is 1200 x 630, paper and ink: the post's title in IBM Plex Sans
beside one of the site's packet fields (solids drawn as hatched
wireframes, packets as squares), the lockup at the foot. The default
card has the lockup, the tagline and a larger field. A field is drawn
by the site's own renderer, which node runs onto a context that records
SVG (site/scripts/field_svg.mjs), so a card shows what the site shows.
Every field is deterministic: a post's is seeded by its slug, and its
shape is the post's `card:` front matter (hero, wall, layers or
cluster) or else picked by the slug, so a rebuild draws the same card.
Text is outlines from the site's own fonts (site/static/fonts, WOFF2),
so nothing needs the fonts installed; rsvg-convert rasterises them.

  python3 brand/cards.py

writes brand/out/cards/ (the SVGs) and the PNGs the site serves:
site/static/img/og-default.png, and for each post in site/blog/
site/static/img/blog/<slug>.png and <slug>-dark.png, light for the
og:image. It needs node and the site's packages (npm ci in site/).
brand/README.md has the setup.
"""
import argparse
import json
import pathlib
import re
import shutil
import subprocess
import zlib

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

HERE = pathlib.Path(__file__).resolve().parent
REPO = HERE.parent
SITE = REPO / "site"
FONTS = SITE / "static" / "fonts"
BLOG = SITE / "blog"
SITE_IMG = SITE / "static" / "img"
FIELD_SCRIPT = SITE / "scripts" / "field_svg.mjs"

W, H = 1200, 630
MARGIN = 72
# A post's title is set in a column this wide, left of its field.
TITLE_WIDTH = 580

# The site's palette (site/src/css/custom.css) for each theme.
THEMES = {
    "light": {"paper": "#f6f6f3", "ink": "#111111", "muted": "#5a5a57",
              "red": "#e0312b", "pass": "#2a9d8f"},
    "dark": {"paper": "#111111", "ink": "#f2f1ec", "muted": "#8f8e88",
             "red": "#ff5a4e", "pass": "#45c4b0"},
}

TAGLINE = "A firewall you program, not configure"

# The site's fields (site/src/components/packets/field.ts).
SHAPES = ("hero", "wall", "layers", "cluster")
# A card is seen small, so a field's lines and packets are drawn as on
# a display of this pixel ratio: twice as heavy.
FIELD_DPR = 2

def num(v):
  """Returns v for SVG: two decimals, no trailing zeros."""
  s = f"{v:.2f}".rstrip("0").rstrip(".")
  return "0" if s in ("-0", "") else s

class Face:
  """A font's outlines and advances, with its pair kerning."""

  def __init__(self, path):
    """Loads the font at path (TTF or WOFF2)."""
    self.tt = TTFont(str(path))
    self.upm = self.tt["head"].unitsPerEm
    self.cmap = self.tt.getBestCmap()
    self.hmtx = self.tt["hmtx"]
    self.glyphs = self.tt.getGlyphSet()
    self.kerns = self._kerning()

  def _kerning(self):
    """Returns {(left, right): x advance} from the GPOS kern lookups,
    pair by pair (format 1) and class by class (format 2)."""
    out = {}
    if "GPOS" not in self.tt:
      return out
    gpos = self.tt["GPOS"].table
    index = set()
    for fr in gpos.FeatureList.FeatureRecord:
      if fr.FeatureTag == "kern":
        index.update(fr.Feature.LookupListIndex)
    pairs = []
    for i in sorted(index):
      for st in gpos.LookupList.Lookup[i].SubTable:
        if getattr(st, "ExtSubTable", None) is not None:
          st = st.ExtSubTable
        if getattr(st, "LookupType", 2) == 2:
          pairs.append(st)
    self._class_pairs = []
    for st in pairs:
      if st.Format == 1:
        for first, ps in zip(st.Coverage.glyphs, st.PairSet):
          for rec in ps.PairValueRecord:
            v = getattr(rec.Value1, "XAdvance", 0) if rec.Value1 else 0
            out.setdefault((first, rec.SecondGlyph), v)
      elif st.Format == 2:
        self._class_pairs.append(st)
    return out

  def kern(self, left, right):
    """The kerning between two glyph names, in font units."""
    if (left, right) in self.kerns:
      return self.kerns[(left, right)]
    for st in self._class_pairs:
      if left not in st.Coverage.glyphs:
        continue
      c1 = st.ClassDef1.classDefs.get(left, 0)
      c2 = st.ClassDef2.classDefs.get(right, 0)
      rec = st.Class1Record[c1].Class2Record[c2]
      v = getattr(rec.Value1, "XAdvance", 0) if rec.Value1 else 0
      if v:
        return v
    return 0

  def names(self, text):
    """The glyph names of text (unknown characters as .notdef)."""
    return [self.cmap.get(ord(ch), ".notdef") for ch in text]

  def width(self, text, size, tracking=0.0):
    """The advance of text at size px, tracking in ems per glyph."""
    names = self.names(text)
    u = 0
    for i, n in enumerate(names):
      u += self.hmtx[n][0]
      if i + 1 < len(names):
        u += self.kern(n, names[i + 1])
    return u * size / self.upm + tracking * size * max(0, len(names) - 1)

  def path(self, text, x, y, size, tracking=0.0):
    """SVG path data of text with its baseline's left end at (x, y)."""
    pen = SVGPathPen(self.glyphs, ntos=num)
    k = size / self.upm
    names = self.names(text)
    for i, n in enumerate(names):
      self.glyphs[n].draw(TransformPen(pen, (k, 0, 0, -k, x, y)))
      x += self.hmtx[n][0] * k + tracking * size
      if i + 1 < len(names):
        x += self.kern(n, names[i + 1]) * k
    return pen.getCommands()

def wrap(face, text, size, width, tracking=0.0):
  """Splits text into lines no wider than width, at spaces."""
  lines, cur = [], ""
  for word in text.split():
    trial = f"{cur} {word}".strip()
    if cur and face.width(trial, size, tracking) > width:
      lines.append(cur)
      cur = word
    else:
      cur = trial
  if cur:
    lines.append(cur)
  return lines

def fields_ready():
  """True if node and the site's packages are here to draw a field."""
  return bool(shutil.which("node")
              and (SITE / "node_modules" / "typescript").is_dir())

def shape_of(slug, card=""):
  """The field a post's card shows: its `card:` front matter if that
  names a shape, else one picked by its slug."""
  if card in SHAPES:
    return card
  return SHAPES[zlib.crc32(slug.encode()) % len(SHAPES)]

def field_svg(shape, seed, theme, x, y, w, h, run=subprocess.run):
  """SVG of the site's field `shape` in the box at (x, y), w by h,
  clipped to it as the site's canvas clips it. The seed places the
  packets and picks the moment (and so the view's angle) drawn."""
  t = THEMES[theme]
  spec = {
      "shape": shape, "seed": seed % 100000, "t": (seed % 4000) / 100,
      "width": w, "height": h, "dpr": FIELD_DPR,
      "colors": {k: t[k] for k in ("ink", "paper", "red", "pass")},
  }
  done = run(["node", str(FIELD_SCRIPT), json.dumps(spec)], check=True,
             capture_output=True, text=True)
  return (f'<svg x="{num(x)}" y="{num(y)}" width="{num(w)}" '
          f'height="{num(h)}" viewBox="0 0 {num(w)} {num(h)}">'
          f'{done.stdout}</svg>')

def lockup(theme, x, y, height):
  """The lockup SVG (brand/out) nested at (x, y), height px tall."""
  text = (HERE / "out" / f"lockup-{theme}.svg").read_text()
  view = re.search(r'viewBox="([^"]+)"', text).group(1)
  vw, vh = map(float, view.split()[2:])
  inner = text[text.index(">") + 1:text.rindex("</svg>")]
  width = height * vw / vh
  return (f'<svg x="{num(x)}" y="{num(y)}" width="{num(width)}" '
          f'height="{num(height)}" viewBox="{view}">{inner}</svg>')

class Fonts:
  """The faces a card uses, from the site's copies."""

  def __init__(self, fonts=FONTS):
    """Loads Plex Sans 500 and Plex Mono 400."""
    self.sans = Face(fonts / "IBMPlexSans-500-normal.woff2")
    self.mono = Face(fonts / "IBMPlexMono-400-normal.woff2")

def frame(theme, body):
  """A whole card's SVG document around body."""
  t = THEMES[theme]
  return (f'<svg xmlns="http://www.w3.org/2000/svg" '
          f'viewBox="0 0 {W} {H}" width="{W}" height="{H}">'
          f'<rect width="{W}" height="{H}" fill="{t["paper"]}"/>'
          f'{body}</svg>\n')

def post_card(fonts, title, date, slug, theme, card=""):
  """The SVG of a post's card: label, title, lockup, field."""
  t = THEMES[theme]
  body = [field_svg(shape_of(slug, card), zlib.crc32(slug.encode()), theme,
                    655, 65, 515, 500)]
  label = f"einheit.dev/blog  {date}"
  body.append(f'<path fill="{t["muted"]}" '
              f'd="{fonts.mono.path(label, MARGIN, MARGIN + 18, 20)}"/>')
  body.append(f'<rect x="{MARGIN}" y="{MARGIN + 38}" width="40" height="3" '
              f'fill="{t["red"]}"/>')
  size, tracking = 54, -0.015
  lines = wrap(fonts.sans, title, size, TITLE_WIDTH, tracking)
  while len(lines) > 5 and size > 36:
    size -= 4
    lines = wrap(fonts.sans, title, size, TITLE_WIDTH, tracking)
  y = MARGIN + 38 + 30 + size
  for line in lines:
    body.append(f'<path fill="{t["ink"]}" '
                f'd="{fonts.sans.path(line, MARGIN, y, size, tracking)}"/>')
    y += size * 1.14
  body.append(lockup(theme, MARGIN - 6, H - MARGIN - 50, 50))
  return frame(theme, "".join(body))

def default_card(fonts, theme="light"):
  """The SVG of the site's default card: lockup, tagline, field."""
  t = THEMES[theme]
  body = [field_svg("hero", 0xE1F, theme, 610, 55, 550, 520)]
  body.append(lockup(theme, MARGIN - 8, 170, 104))
  size, tracking = 40, -0.01
  y = 350
  for line in wrap(fonts.sans, TAGLINE, size, 520, tracking):
    body.append(f'<path fill="{t["ink"]}" '
                f'd="{fonts.sans.path(line, MARGIN, y, size, tracking)}"/>')
    y += size * 1.2
  body.append(f'<rect x="{MARGIN}" y="{H - MARGIN - 34}" width="40" '
              f'height="3" fill="{t["red"]}"/>')
  body.append(f'<path fill="{t["muted"]}" '
              f'd="{fonts.mono.path("einheit.dev", MARGIN, H - MARGIN, 22)}"/>')
  return frame(theme, "".join(body))

def posts(blog=BLOG):
  """Every post in blog/: [(slug, title, date, card)], drafts
  included; card is the post's `card:` front matter or ""."""
  out = []
  for f in sorted(blog.glob("*/index.md*")) + sorted(blog.glob("*.md*")):
    m = re.match(r"(\d{4}-\d{2}-\d{2})-(.+?)(?:\.mdx?)?$",
                 f.parent.name if f.stem == "index" else f.name)
    if not m:
      continue
    front = re.match(r"---\n(.*?)\n---", f.read_text(), re.S)
    fm = front.group(1) if front else ""

    def field_of(k, fm=fm):
      v = re.search(rf"^{k}:\s*(.*)$", fm, re.M)
      return v.group(1).strip().strip('"') if v else ""

    out.append((field_of("slug") or m.group(2), field_of("title"),
                m.group(1), field_of("card")))
  return out

def svgs(fonts=None, blog=BLOG):
  """Returns {file name: SVG text} of every card."""
  fonts = fonts or Fonts()
  out = {"og-default.svg": default_card(fonts)}
  for slug, title, date, card in posts(blog):
    for theme in THEMES:
      suffix = "" if theme == "light" else "-dark"
      out[f"blog-{slug}{suffix}.svg"] = post_card(fonts, title, date, slug,
                                                  theme, card)
  return out

def site_name(name):
  """The site's path (under static/img) of a card's PNG."""
  if name.startswith("blog-"):
    return "blog/" + name[len("blog-"):-len(".svg")] + ".png"
  return name[:-len(".svg")] + ".png"

def build(out, site_img=None, run=subprocess.run):
  """Writes the SVGs into out and their PNGs into site_img."""
  out.mkdir(parents=True, exist_ok=True)
  for name, text in svgs().items():
    (out / name).write_text(text)
    if site_img:
      dst = site_img / site_name(name)
      dst.parent.mkdir(parents=True, exist_ok=True)
      run(["rsvg-convert", "-w", str(W), "-h", str(H), "-o", str(dst),
           str(out / name)], check=True)

def main(argv=None):
  """Parses arguments and builds."""
  ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
  ap.add_argument("--out", type=pathlib.Path, default=HERE / "out" / "cards")
  ap.add_argument("--site", type=pathlib.Path, default=SITE_IMG)
  ap.add_argument("--no-site", action="store_true")
  a = ap.parse_args(argv)
  build(a.out, None if a.no_site else a.site)

if __name__ == "__main__":
  main()
