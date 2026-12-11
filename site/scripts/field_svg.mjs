// Draws a packet field as SVG with the site's own renderer, for the
// social cards (brand/cards.py): the renderer draws onto a context that
// records its paths instead of painting them, so a card shows what the
// site shows.
// Usage: node scripts/field_svg.mjs '<json>', where the JSON has shape,
// seed, t, width, height, dpr and colors (ink, paper, red, pass). Prints
// one <g> element, width by height, with its origin at the top left.

import {fileURLToPath} from 'node:url';
import {load} from './packets_bundle.mjs';

// A coordinate for SVG: two decimals, no trailing zeros.
function num(v) {
  const s = v.toFixed(2).replace(/\.?0+$/, '');
  return s === '-0' || s === '' ? '0' : s;
}

/**
 * The part of a canvas 2D context the field renderer uses, recording
 * each fill and stroke as an SVG element in `out`.
 */
export class SvgContext {
  constructor() {
    this.out = [];
    this.fillStyle = '#000';
    this.strokeStyle = '#000';
    this.globalAlpha = 1;
    this.lineWidth = 1;
    this.lineCap = 'butt';
    this.lineJoin = 'miter';
    this.dash = [];
    this.path = [];
  }

  beginPath() {
    this.path = [];
  }

  moveTo(x, y) {
    this.path.push(`M${num(x)} ${num(y)}`);
  }

  lineTo(x, y) {
    this.path.push(`L${num(x)} ${num(y)}`);
  }

  closePath() {
    this.path.push('Z');
  }

  rect(x, y, w, h) {
    this.path.push(`M${num(x)} ${num(y)}h${num(w)}v${num(h)}h${num(-w)}Z`);
  }

  setLineDash(dash) {
    this.dash = dash;
  }

  // The opacity attribute for `name`, or nothing when it is opaque.
  alpha(name) {
    return this.globalAlpha >= 0.999 ? ''
      : ` ${name}="${num(this.globalAlpha)}"`;
  }

  fill() {
    if (this.path.length) {
      this.out.push(`<path d="${this.path.join('')}" `
        + `fill="${this.fillStyle}"${this.alpha('fill-opacity')}/>`);
    }
  }

  stroke() {
    if (!this.path.length) {
      return;
    }
    const dash = this.dash.length
      ? ` stroke-dasharray="${this.dash.map(num).join(' ')}"` : '';
    this.out.push(`<path d="${this.path.join('')}" fill="none" `
      + `stroke="${this.strokeStyle}" stroke-width="${num(this.lineWidth)}" `
      + `stroke-linecap="${this.lineCap}" `
      + `stroke-linejoin="${this.lineJoin}"`
      + `${this.alpha('stroke-opacity')}${dash}/>`);
  }

  fillRect(x, y, w, h) {
    this.out.push(`<rect x="${num(x)}" y="${num(y)}" width="${num(w)}" `
      + `height="${num(h)}" fill="${this.fillStyle}"`
      + `${this.alpha('fill-opacity')}/>`);
  }
}

/**
 * The field `shape` at `t` seconds as one SVG <g>, `width` by `height`.
 * `dpr` scales the lines and the packets as a display's pixel ratio
 * does: 2 draws them twice as heavy in the same box.
 */
export function fieldSvg({shape, seed, t, width, height, dpr = 1, colors}) {
  const api = load();
  const renderer = api.fieldRenderer(shape, seed);
  const ctx = new SvgContext();
  renderer.resize(width / dpr, height / dpr, dpr);
  renderer.draw(ctx, t, {ink2: colors.ink, mono: 'monospace', ...colors});
  return `<g>${ctx.out.join('')}</g>`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) {
    console.error("usage: node scripts/field_svg.mjs '<json>'");
    process.exit(2);
  }
  process.stdout.write(fieldSvg(JSON.parse(process.argv[2])));
}
