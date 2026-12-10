// field_svg.mjs: the recording context writes what a canvas would paint,
// and a field drawn through it is one group, the same on every run,
// fitted to its box, in the colours it was given.

import assert from 'node:assert/strict';
import test from 'node:test';
import {SvgContext, fieldSvg} from './field_svg.mjs';

const COLORS = {ink: '#111111', paper: '#f6f6f3', red: '#e0312b',
                pass: '#2a9d8f'};

function field(over = {}) {
  return fieldSvg({shape: 'hero', seed: 7, t: 6, width: 520, height: 480,
                   dpr: 2, colors: COLORS, ...over});
}

test('a fill is a path in the fill colour, opaque unless told', () => {
  const ctx = new SvgContext();
  ctx.fillStyle = '#123456';
  ctx.beginPath();
  ctx.moveTo(1, 2);
  ctx.lineTo(3.456, 4);
  ctx.closePath();
  ctx.fill();
  assert.deepEqual(ctx.out, ['<path d="M1 2L3.46 4Z" fill="#123456"/>']);
  ctx.globalAlpha = 0.5;
  ctx.fillRect(0, 0, 2, 2);
  assert.equal(ctx.out[1], '<rect x="0" y="0" width="2" height="2" '
    + 'fill="#123456" fill-opacity="0.5"/>');
});

test('a stroke carries its width, caps and dashes', () => {
  const ctx = new SvgContext();
  ctx.strokeStyle = 'rgb(1,2,3)';
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(10, 0);
  ctx.stroke();
  assert.equal(ctx.out[0], '<path d="M0 0L10 0" fill="none" '
    + 'stroke="rgb(1,2,3)" stroke-width="1.5" stroke-linecap="round" '
    + 'stroke-linejoin="miter" stroke-dasharray="4 4"/>');
});

test('an empty path draws nothing, and beginPath forgets the last', () => {
  const ctx = new SvgContext();
  ctx.fill();
  ctx.stroke();
  ctx.rect(0, 0, 1, 1);
  ctx.beginPath();
  ctx.fill();
  assert.deepEqual(ctx.out, []);
});

test('a field is one group, the same for the same input', () => {
  const a = field();
  assert.ok(a.startsWith('<g>') && a.endsWith('</g>'));
  assert.equal(a, field());
  assert.notEqual(a, field({seed: 8}));
  assert.notEqual(a, field({shape: 'cluster'}));
  assert.notEqual(a, field({t: 9}));
});

// The solids and packets are fitted to the box; the floor's dots may
// pass its edge, as on the site, where the canvas clips them.
test('a field fills its box and little falls outside it', () => {
  for (const shape of ['hero', 'wall', 'layers', 'cluster']) {
    const svg = field({shape});
    const points = [...svg.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)]
      .map(([, x, y]) => [Number(x), Number(y)]);
    assert.ok(points.length > 50, `${shape}: ${points.length} points`);
    const inside = points.filter(
      ([x, y]) => x >= 0 && x <= 520 && y >= 0 && y <= 480);
    assert.ok(inside.length > points.length * 0.9,
              `${shape}: ${inside.length} of ${points.length} inside`);
    const xs = inside.map((p) => p[0]);
    assert.ok(Math.max(...xs) - Math.min(...xs) > 520 * 0.6,
              `${shape} is as wide as its box allows`);
  }
});

test('a field is drawn in the colours it was given', () => {
  const svg = field();
  assert.ok(svg.includes(`fill="${COLORS.red}"`), 'a dropped packet');
  assert.ok(svg.includes(`fill="${COLORS.pass}"`), 'an allowed packet');
  const dark = field({colors: {...COLORS, ink: '#f2f1ec',
                               paper: '#111111'}});
  assert.notEqual(svg, dark);
  assert.ok(dark.includes('fill="#111111"'), 'the paper under a face');
});
