"""brand/cards.py: every card is a valid 1200 x 630 SVG, a post's is
the same on every build and differs from another post's, its field is
the site's own drawing in the shape the post names, titles wrap inside
the card, and the committed cards and PNGs are current."""
import json
import pathlib
import struct
import sys
import xml.etree.ElementTree as ET

import pytest

pytest.importorskip("brotli")

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import cards  # noqa: E402  pylint: disable=wrong-import-position

NS = "{http://www.w3.org/2000/svg}"

# The cards that hold a field need node and the site's packages.
needs_fields = pytest.mark.skipif(
    not cards.fields_ready(),
    reason="node and site/node_modules (npm ci in site/) draw the fields")

@pytest.fixture(scope="module", name="fonts")
def fixture_fonts():
  """The site's fonts, loaded once."""
  return cards.Fonts()

@pytest.fixture(scope="module", name="outputs")
def fixture_outputs(fonts):
  """Every card the script makes, as {name: SVG text}."""
  return cards.svgs(fonts)

@needs_fields
def test_a_default_card_and_two_per_post(outputs):
  """og-default, and each post light and dark."""
  assert "og-default.svg" in outputs
  for slug, title, date, card in cards.posts():
    assert title and len(date) == 10
    assert card == "" or card in cards.SHAPES
    assert f"blog-{slug}.svg" in outputs
    assert f"blog-{slug}-dark.svg" in outputs

@needs_fields
def test_every_card_is_a_valid_svg_of_the_card_size(outputs):
  """Parses, 1200 x 630, on the theme's paper."""
  for name, text in outputs.items():
    root = ET.fromstring(text)
    assert root.get("viewBox") == f"0 0 {cards.W} {cards.H}", name
    paper = root.find(NS + "rect").get("fill")
    theme = "dark" if name.endswith("-dark.svg") else "light"
    assert paper == cards.THEMES[theme]["paper"], name

@needs_fields
def test_a_field_is_the_same_for_a_seed_and_differs_between(fonts):
  """Seeded by the slug: stable, and another post looks different."""
  a = cards.post_card(fonts, "A title", "2026-01-01", "one", "light")
  b = cards.post_card(fonts, "A title", "2026-01-01", "one", "light")
  c = cards.post_card(fonts, "A title", "2026-01-01", "two", "light")
  assert a == b
  assert a != c

@needs_fields
def test_a_long_title_wraps_inside_the_card(fonts):
  """No line wider than the text column, at most five lines."""
  title = "A much longer title than any post should have " * 3
  lines = cards.wrap(fonts.sans, title, 54, cards.TITLE_WIDTH)
  assert len(lines) > 2
  for line in lines:
    assert fonts.sans.width(line, 54) <= cards.TITLE_WIDTH
  card = cards.post_card(fonts, title, "2026-01-01", "long", "light")
  ET.fromstring(card)

def test_kerning_is_read(fonts):
  """Plex Sans kerns some pair, so the titles are set as the site
  sets them, not glyph by glyph."""
  assert fonts.sans.kerns or fonts.sans._class_pairs  # noqa: SLF001

def test_a_post_names_its_field_or_its_slug_picks_one():
  """`card:` wins when it is a shape; else the slug decides, always the
  same way."""
  assert cards.shape_of("any-post", "layers") == "layers"
  assert cards.shape_of("any-post", "nonsense") in cards.SHAPES
  assert cards.shape_of("any-post") == cards.shape_of("any-post")
  picked = {cards.shape_of(f"post-{i}") for i in range(40)}
  assert picked == set(cards.SHAPES)

def test_a_field_is_asked_of_the_sites_renderer():
  """node is run on the site's script with the shape, the box and the
  theme's colours, and its group is clipped to the box."""
  calls = []

  class Done:
    """What subprocess.run returns."""
    stdout = "<g><rect/></g>"

  def run(cmd, **kwargs):
    calls.append((cmd, kwargs))
    return Done()

  svg = cards.field_svg("wall", 123456, "dark", 10, 20, 300, 200, run=run)
  (cmd, kwargs), = calls
  assert cmd[0] == "node" and cmd[1] == str(cards.FIELD_SCRIPT)
  assert kwargs["check"] is True
  spec = json.loads(cmd[2])
  assert spec["shape"] == "wall"
  assert (spec["width"], spec["height"]) == (300, 200)
  assert spec["dpr"] == cards.FIELD_DPR
  assert spec["colors"]["ink"] == cards.THEMES["dark"]["ink"]
  assert spec["colors"]["pass"] == cards.THEMES["dark"]["pass"]
  assert 0 <= spec["t"] < 40
  root = ET.fromstring(svg.replace("<svg ", f'<svg xmlns="{NS[1:-1]}" ', 1))
  assert (root.get("x"), root.get("y")) == ("10", "20")
  assert (root.get("width"), root.get("height")) == ("300", "200")
  assert root.find(NS + "g") is not None

@needs_fields
def test_a_post_card_draws_the_field_it_names(fonts):
  """Two posts alike but for `card:` get different drawings, in the
  theme's colours."""
  a = cards.post_card(fonts, "A title", "2026-01-01", "one", "light",
                      "hero")
  b = cards.post_card(fonts, "A title", "2026-01-01", "one", "light",
                      "cluster")
  assert a != b
  assert cards.THEMES["light"]["red"] in a
  dark = cards.post_card(fonts, "A title", "2026-01-01", "one", "dark",
                         "hero")
  assert cards.THEMES["dark"]["red"] in dark

def png_size(path):
  """(width, height) from a PNG's header."""
  with open(path, "rb") as f:
    head = f.read(24)
  return struct.unpack(">II", head[16:24])

@needs_fields
def test_the_committed_cards_are_current(outputs):
  """brand/out/cards holds what the script makes now, and the site has
  a PNG of each, 1200 x 630: rerun cards.py after changing it or a
  post's title."""
  for name, text in outputs.items():
    assert (cards.HERE / "out" / "cards" / name).read_text() == text, name
    png = cards.SITE_IMG / cards.site_name(name)
    assert png_size(png) == (cards.W, cards.H), png
