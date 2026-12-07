// Solids: what the packet fields and scenes are built of. A solid is a
// box with its twelve edges chamfered, drawn as a pen would draw it: a
// wireframe (the outline heavy, the edges inside it fine, the hidden
// ones faint, so it stays see-through) with its faces shaded by
// hatching. The light is above and to the left: the top is left clear,
// the faces across z are hatched once and the faces across x are
// cross-hatched; a chamfer catches the light and stays clear. A top may
// be ruled into tiles instead (a table, a plate of a policy). The
// hatching is on the surface, not the screen, so it turns with the view.
// A wall with battlements is one solid too: a prism, its outline cut
// the same way. A mesh is made once per size; a frame projects its
// corners and its hatch lines and strokes five paths.

/** World to screen: x, y in device pixels and depth (larger is further). */
export type Put = (x: number, y: number, z: number) =>
  [number, number, number];

/** How a face is shaded. */
export const CLEAR = 0;
export const HATCH = 1;
export const CROSS = 2;

/** One flat face of a mesh. */
export interface Face {
  /** Its corners (indices), in order around its outward normal. */
  v: number[];
  /** Its outward normal. */
  n: [number, number, number];
  /** CLEAR, HATCH or CROSS. */
  tone: number;
  /** Hatch lines on it, each x0, y0, z0, x1, y1, z1. */
  hatch: Float32Array;
}

/** An edge of a mesh: two corners and the two faces it joins. */
export interface Edge {
  a: number;
  b: number;
  f0: number;
  f1: number;
}

/** A chamfered solid about the origin. */
export interface Mesh {
  /** Its corners, x, y, z each (24 of them for a box). */
  p: Float32Array;
  /** For a box: 6 sides, 12 chamfers and 8 corners. */
  faces: Face[];
  edges: Edge[];
}

/** What a mesh is made from. */
export interface MeshSpec {
  /** Its sides along x, y (height) and z. */
  sx: number;
  sy: number;
  sz: number;
  /** The width cut from each edge; at most 0.3 of the thinnest side. */
  chamfer: number;
  /** The distance between hatch lines. */
  hatch: number;
  /** Rules the top into this many tiles along x and z, if given. */
  tiles?: [number, number];
}

/** The shading of a side facing along `axis` (0 x, 1 y, 2 z). */
export function toneOf(axis: number): number {
  return axis === 1 ? CLEAR : axis === 2 ? HATCH : CROSS;
}

/**
 * Diagonal hatch lines over the rectangle u0..u1 by v0..v1, `step`
 * apart: one set (u + v constant) or, with `cross`, the other too. The
 * lines are placed from the origin, not the rectangle, so those of two
 * rectangles side by side meet. Each line is u0, v0, u1, v1.
 */
export function hatchRect(u0: number, u1: number, v0: number, v1: number,
                          step: number, cross: boolean): number[][] {
  const out: number[][] = [];
  if (step <= 0 || u1 <= u0 || v1 <= v0) {
    return out;
  }
  // Lines `step` apart are step * sqrt(2) apart along u + v.
  const dk = step * Math.SQRT2;
  for (const dir of cross ? [1, -1] : [1]) {
    // u + dir * v = k: the range of k over the rectangle.
    const lo = u0 + Math.min(dir * v0, dir * v1);
    const hi = u1 + Math.max(dir * v0, dir * v1);
    for (let i = Math.ceil(lo / dk - 0.5); (i + 0.5) * dk < hi; i++) {
      const k = (i + 0.5) * dk;
      const a = Math.max(u0, dir > 0 ? k - v1 : k + v0);
      const b = Math.min(u1, dir > 0 ? k - v0 : k + v1);
      if (b - a > step * 0.2) {
        out.push([a, dir * (k - a), b, dir * (k - b)]);
      }
    }
  }
  return out;
}

/** hatchRect() over the rectangle -a..a by -b..b. */
export function hatchLines(a: number, b: number, step: number,
                           cross: boolean): number[][] {
  return hatchRect(-a, a, -b, b, step, cross);
}

// The corner at signs s (0 or 1 for -, + along x, y, z) on the side
// facing along `axis`.
function corner(s: number[], axis: number): number {
  return ((s[0] * 2 + s[1]) * 2 + s[2]) * 3 + axis;
}

// Orders a face's corners around its normal.
function around(p: Float32Array, v: number[], n: number[]): number[] {
  const c = [0, 0, 0];
  for (const i of v) {
    for (let k = 0; k < 3; k++) {
      c[k] += p[i * 3 + k] / v.length;
    }
  }
  // A basis of the face's plane, u x w = n.
  const t = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = [t[1] * n[2] - t[2] * n[1], t[2] * n[0] - t[0] * n[2],
             t[0] * n[1] - t[1] * n[0]];
  const w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2],
             n[0] * u[1] - n[1] * u[0]];
  const angle = (i: number): number => {
    const d = [p[i * 3] - c[0], p[i * 3 + 1] - c[1], p[i * 3 + 2] - c[2]];
    return Math.atan2(d[0] * w[0] + d[1] * w[1] + d[2] * w[2],
                      d[0] * u[0] + d[1] * u[1] + d[2] * u[2]);
  };
  return [...v].sort((i, j) => angle(i) - angle(j));
}

/** The mesh of a chamfered box. */
export function mesh(spec: MeshSpec): Mesh {
  const h = [spec.sx / 2, spec.sy / 2, spec.sz / 2];
  const c = Math.max(1e-4 * Math.min(...h),
                     Math.min(spec.chamfer, 0.6 * Math.min(...h)));
  const p = new Float32Array(72);
  const signs: number[][] = [];
  for (let i = 0; i < 8; i++) {
    signs.push([(i >> 2) & 1, (i >> 1) & 1, i & 1]);
  }
  for (const s of signs) {
    for (let axis = 0; axis < 3; axis++) {
      for (let k = 0; k < 3; k++) {
        p[corner(s, axis) * 3 + k] =
          (s[k] ? 1 : -1) * (k === axis ? h[k] : h[k] - c);
      }
    }
  }
  const faces: Face[] = [];
  const face = (v: number[], n: number[], tone: number,
                hatch: number[] = []): void => {
    const len = Math.hypot(n[0], n[1], n[2]);
    const unit: [number, number, number] =
      [n[0] / len, n[1] / len, n[2] / len];
    faces.push({v: around(p, v, unit), n: unit, tone,
                hatch: Float32Array.from(hatch)});
  };
  // The six sides, each with its hatching.
  for (let axis = 0; axis < 3; axis++) {
    const iu = (axis + 1) % 3;
    const iv = (axis + 2) % 3;
    for (const side of [0, 1]) {
      const n = [0, 0, 0];
      n[axis] = side ? 1 : -1;
      const at = (u: number, v: number): number[] => {
        const q = [0, 0, 0];
        q[axis] = n[axis] * h[axis];
        q[iu] = u;
        q[iv] = v;
        return q;
      };
      const a = h[iu] - c;
      const b = h[iv] - c;
      const tone = toneOf(axis);
      const lines: number[] = [];
      if (axis === 1 && side === 1 && spec.tiles) {
        // The top, ruled into tiles: iu is z and iv is x here.
        const [nx, nz] = spec.tiles;
        for (let i = 1; i < nz; i++) {
          const u = -a + (2 * a * i) / nz;
          lines.push(...at(u, -b), ...at(u, b));
        }
        for (let i = 1; i < nx; i++) {
          const v = -b + (2 * b * i) / nx;
          lines.push(...at(-a, v), ...at(a, v));
        }
      } else if (tone !== CLEAR) {
        for (const l of hatchLines(a, b, spec.hatch, tone === CROSS)) {
          lines.push(...at(l[0], l[1]), ...at(l[2], l[3]));
        }
      }
      face(signs.filter((s) => s[axis] === side)
        .map((s) => corner(s, axis)), n, tone, lines);
    }
  }
  // The twelve chamfers: between the sides along a and b.
  for (let a = 0; a < 3; a++) {
    for (let b = a + 1; b < 3; b++) {
      for (const sa of [0, 1]) {
        for (const sb of [0, 1]) {
          const n = [0, 0, 0];
          n[a] = sa ? 1 : -1;
          n[b] = sb ? 1 : -1;
          const on = signs.filter((s) => s[a] === sa && s[b] === sb);
          face(on.flatMap((s) => [corner(s, a), corner(s, b)]), n, CLEAR);
        }
      }
    }
  }
  // The eight corners, each a triangle.
  for (const s of signs) {
    face([0, 1, 2].map((axis) => corner(s, axis)),
         s.map((k) => (k ? 1 : -1)), CLEAR);
  }
  return {p, faces, edges: edgesOf(faces, 24)};
}

// The edges of `faces` over `n` corners, each with its two faces.
function edgesOf(faces: Face[], n: number): Edge[] {
  const byKey = new Map<number, Edge>();
  faces.forEach((f, fi) => {
    f.v.forEach((a, i) => {
      const b = f.v[(i + 1) % f.v.length];
      const key = Math.min(a, b) * n + Math.max(a, b);
      const e = byKey.get(key);
      if (e) {
        e.f1 = fi;
      } else {
        byKey.set(key, {a, b, f0: fi, f1: fi});
      }
    });
  });
  return [...byKey.values()];
}

/** What a prism is made from. */
export interface PrismSpec {
  /**
   * Its outline, each corner z, y, every side along z or y (a wall with
   * its battlements), not crossing itself.
   */
  profile: number[][];
  /** Its thickness along x. */
  sx: number;
  /** The width cut from the outline's edges on both faces. */
  chamfer: number;
  /** The distance between hatch lines. */
  hatch: number;
}

/**
 * The mesh of a prism: `profile` in the z, y plane, `sx` thick along x
 * about the origin, the edges around both of its faces chamfered. The
 * faces across x are cross-hatched and the rim's sides across z are
 * hatched, as a box's are.
 */
export function prism(spec: PrismSpec): Mesh {
  let poly = spec.profile;
  const n = poly.length;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const [z0, y0] = poly[i];
    const [z1, y1] = poly[(i + 1) % n];
    area += z0 * y1 - z1 * y0;
  }
  if (area < 0) {
    poly = [...poly].reverse();
  }
  // Each side's outward normal (z, y), the outline being anticlockwise.
  const out = poly.map(([z0, y0], i) => {
    const [z1, y1] = poly[(i + 1) % n];
    const len = Math.hypot(z1 - z0, y1 - y0);
    return [(y1 - y0) / len, -(z1 - z0) / len];
  });
  let least = Infinity;
  for (let i = 0; i < n; i++) {
    const [z1, y1] = poly[(i + 1) % n];
    least = Math.min(least, Math.hypot(z1 - poly[i][0], y1 - poly[i][1]));
  }
  const h = spec.sx / 2;
  const c = Math.max(1e-4 * h, Math.min(spec.chamfer, 0.6 * h, 0.3 * least));
  // The outline drawn in by the chamfer, for the two faces.
  const inner = poly.map(([z, y], i) => {
    const a = out[(i + n - 1) % n];
    const b = out[i];
    return [z - c * (a[0] + b[0]), y - c * (a[1] + b[1])];
  });
  // Four rings of corners: the front face, the rim's two, the back face.
  const p = new Float32Array(4 * n * 3);
  const rings: [number, number[][]][] =
    [[h, inner], [h - c, poly], [c - h, poly], [-h, inner]];
  rings.forEach(([x, ring], r) => {
    ring.forEach(([z, y], i) => {
      p.set([x, y, z], (r * n + i) * 3);
    });
  });
  const faces: Face[] = [];
  const face = (v: number[], normal: number[], tone: number,
                hatch: number[] = []): void => {
    const len = Math.hypot(normal[0], normal[1], normal[2]);
    const unit: [number, number, number] =
      [normal[0] / len, normal[1] / len, normal[2] / len];
    // Newell's normal says which way the corners wind.
    let w = 0;
    for (let i = 0; i < v.length; i++) {
      const a = v[i] * 3;
      const b = v[(i + 1) % v.length] * 3;
      w += unit[0] * (p[a + 1] - p[b + 1]) * (p[a + 2] + p[b + 2])
        + unit[1] * (p[a + 2] - p[b + 2]) * (p[a] + p[b])
        + unit[2] * (p[a] - p[b]) * (p[a + 1] + p[b + 1]);
    }
    faces.push({v: w < 0 ? [...v].reverse() : v, n: unit, tone,
                hatch: Float32Array.from(hatch)});
  };
  const ring = (r: number): number[] => poly.map((_, i) => r * n + i);
  // The two faces: cross-hatched over the rectangles they are made of
  // (between neighbouring z of the outline, wherever that is inside).
  const zs = [...new Set(inner.map((q) => q[0]))].sort((a, b) => a - b);
  const lines: number[][] = [];
  for (let k = 0; k + 1 < zs.length; k++) {
    const mid = (zs[k] + zs[k + 1]) / 2;
    // The y at which the outline crosses this strip, in pairs.
    const ys: number[] = [];
    inner.forEach(([z0, y0], i) => {
      const z1 = inner[(i + 1) % n][0];
      if (Math.min(z0, z1) < mid && mid < Math.max(z0, z1)) {
        ys.push(y0);
      }
    });
    ys.sort((a, b) => a - b);
    for (let j = 0; j + 1 < ys.length; j += 2) {
      lines.push(...hatchRect(zs[k], zs[k + 1], ys[j], ys[j + 1],
                              spec.hatch, true));
    }
  }
  for (const [r, x] of [[0, h], [3, -h]]) {
    face(ring(r), [Math.sign(x), 0, 0], CROSS,
         lines.flatMap((l) => [x, l[1], l[0], x, l[3], l[2]]));
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const [oz, oy] = out[i];
    face([i, j, n + j, n + i], [1, oy, oz], CLEAR);
    face([3 * n + i, 3 * n + j, 2 * n + j, 2 * n + i], [-1, oy, oz], CLEAR);
    // The rim: hatched where it faces along z.
    const rim: number[] = [];
    if (Math.abs(oz) > 0.5) {
      const y0 = Math.min(poly[i][1], poly[j][1]);
      const y1 = Math.max(poly[i][1], poly[j][1]);
      for (const l of hatchRect(c - h, h - c, y0, y1, spec.hatch, false)) {
        rim.push(l[0], l[1], poly[i][0], l[2], l[3], poly[i][0]);
      }
    }
    face([n + i, n + j, 2 * n + j, 2 * n + i], [0, oy, oz],
         Math.abs(oz) > 0.5 ? HATCH : CLEAR, rim);
  }
  return {p, faces, edges: edgesOf(faces, 4 * n)};
}

// Scratch for a frame: the corners on screen.
let SX = new Float64Array(24);
let SY = new Float64Array(24);

/**
 * Which faces of `m`, centred at (cx, cy, cz), face the viewer under
 * `put`: by the way each one's corners wind on screen, so it holds for a
 * perspective too. Leaves the corners' screen positions in the scratch.
 */
export function facing(m: Mesh, put: Put, cx = 0, cy = 0, cz = 0):
    boolean[] {
  const count = m.p.length / 3;
  if (count > SX.length) {
    SX = new Float64Array(count);
    SY = new Float64Array(count);
  }
  for (let i = 0; i < count; i++) {
    const s = put(cx + m.p[i * 3], cy + m.p[i * 3 + 1], cz + m.p[i * 3 + 2]);
    SX[i] = s[0];
    SY[i] = s[1];
  }
  return m.faces.map((f) => {
    let area = 0;
    for (let i = 0; i < f.v.length; i++) {
      const a = f.v[i];
      const b = f.v[(i + 1) % f.v.length];
      area += SX[a] * SY[b] - SX[b] * SY[a];
    }
    // Screen y grows down and depth grows away, so a face seen from
    // outside winds this way.
    return area > 0;
  });
}

/** How a solid is drawn. */
export interface Stroke {
  /** The lines' colour. */
  color: string;
  /** The ground's colour, laid under the faces towards the viewer. */
  paper: string;
  /** How much of what is behind the solid that fill hides, 0 to 1. */
  fill: number;
  /** The width of a fine edge, in device pixels. */
  line: number;
}

/**
 * The distance between hatch lines and the width of a fine edge, in CSS
 * pixels, for the renderers.
 */
export const HATCH_GAP = 5.5;
export const EDGE_LINE = 1;
/** The outline is this much heavier than an edge inside it. */
export const OUTLINE = 1.35;
/** Hatching is this much finer than an edge, and this much fainter. */
export const HATCH_WIDTH = 0.6;
export const HATCH_ALPHA = 0.45;
/** A hidden edge is this faint. */
export const HIDDEN_ALPHA = 0.45;

/** Draws `m` centred at (cx, cy, cz) under `put`. */
export function drawSolid(ctx: CanvasRenderingContext2D, m: Mesh, put: Put,
                          cx: number, cy: number, cz: number,
                          stroke: Stroke): void {
  const front = facing(m, put, cx, cy, cz);
  const base = ctx.globalAlpha;
  const edges = (want: number): void => {
    ctx.beginPath();
    for (const e of m.edges) {
      if ((front[e.f0] ? 1 : 0) + (front[e.f1] ? 1 : 0) === want) {
        ctx.moveTo(SX[e.a], SY[e.a]);
        ctx.lineTo(SX[e.b], SY[e.b]);
      }
    }
    ctx.stroke();
  };
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = stroke.color;
  // The edges out of sight, faint.
  ctx.globalAlpha = base * HIDDEN_ALPHA;
  ctx.lineWidth = stroke.line * HATCH_WIDTH;
  edges(0);
  // The ground's colour under the faces in sight.
  if (stroke.fill > 0) {
    ctx.globalAlpha = base * stroke.fill;
    ctx.fillStyle = stroke.paper;
    ctx.beginPath();
    m.faces.forEach((f, fi) => {
      if (front[fi]) {
        ctx.moveTo(SX[f.v[0]], SY[f.v[0]]);
        for (let i = 1; i < f.v.length; i++) {
          ctx.lineTo(SX[f.v[i]], SY[f.v[i]]);
        }
        ctx.closePath();
      }
    });
    ctx.fill();
  }
  // The hatching.
  ctx.globalAlpha = base * HATCH_ALPHA;
  ctx.beginPath();
  m.faces.forEach((f, fi) => {
    if (!front[fi]) {
      return;
    }
    const l = f.hatch;
    for (let i = 0; i < l.length; i += 6) {
      const a = put(cx + l[i], cy + l[i + 1], cz + l[i + 2]);
      const b = put(cx + l[i + 3], cy + l[i + 4], cz + l[i + 5]);
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
    }
  });
  ctx.stroke();
  // The edges in sight, and the outline over them.
  ctx.globalAlpha = base;
  ctx.lineWidth = stroke.line;
  edges(2);
  ctx.lineWidth = stroke.line * OUTLINE;
  edges(1);
}
