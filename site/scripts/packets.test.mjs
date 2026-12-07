// Tests for the packet fields and scenes (src/components/packets/):
// the fields are the same on every load, and every scene's FWL is
// copied from the file it names and acted out consistently.
// Run with `npm test`.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import {load} from './packets_bundle.mjs';

// The checkout of f the scenes' sources are read from, as the build
// reads it: F_DIR, else the release ../tools/site_docs.py fetched into
// .f/ (npm run sync).
const F_ROOT = process.env.F_DIR
  ? path.resolve(process.env.F_DIR)
  : path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..',
              '.f');
const NO_F = fs.existsSync(path.join(F_ROOT, 'docs'))
  ? false : `no checkout of f in ${F_ROOT}: npm run sync, or set F_DIR`;
const api = load();
const SHAPES = ['hero', 'wall', 'layers', 'cluster'];

test('rng repeats for a seed and differs between seeds', () => {
  const a = api.rng(42);
  const b = api.rng(42);
  const c = api.rng(43);
  const xs = [a(), a(), a()];
  assert.deepEqual(xs, [b(), b(), b()]);
  assert.notDeepEqual(xs, [c(), c(), c()]);
  for (const x of xs) {
    assert.ok(x >= 0 && x < 1);
  }
});

for (const shape of SHAPES) {
  test(`${shape}: deterministic, finite, mostly ink`, () => {
    const one = api.buildShape(shape, 1, undefined, 12.5);
    const two = api.buildShape(shape, 1, undefined, 12.5);
    // A few solids and a few dozen packets, not thousands of points.
    assert.ok(one.solids.length >= 1 && one.solids.length <= 12,
              `${one.solids.length} solids`);
    assert.ok(one.n >= 20 && one.n < 100, `${one.n} packets`);
    assert.deepEqual(Array.from(one.x), Array.from(two.x));
    assert.deepEqual(one.solids, two.solids);
    let red = 0;
    for (let i = 0; i < one.n; i++) {
      assert.ok(Number.isFinite(one.x[i] + one.y[i] + one.z[i]));
      assert.ok(one.a[i] >= 0 && one.a[i] <= 1, `alpha ${one.a[i]}`);
      assert.ok(one.sz[i] > 0);
      red += one.red[i];
    }
    for (const b of one.solids) {
      assert.ok(Number.isFinite(b.x + b.y + b.z));
      assert.ok(b.sx > 0 && b.sy > 0 && b.sz > 0 && b.chamfer > 0);
    }
    assert.ok(red > 0, 'some red');
    assert.ok(red / one.n < 0.5, `red share ${red / one.n}`);
  });

  test(`${shape}: packets are marked allowed past the gate, never red`, () => {
    let ok = 0;
    for (const t of [0, 3, 7.5, 12.5, 20]) {
      const c = api.buildShape(shape, 1, undefined, t);
      for (let i = 0; i < c.n; i++) {
        assert.ok(!(c.ok[i] && c.red[i]), 'a dropped packet is not allowed');
        ok += c.ok[i];
      }
      assert.ok(ok < c.n * 5, 'not every packet at every time');
    }
    assert.ok(ok > 0, 'some allowed');
  });

  test(`${shape}: the fit holds every point, whatever the view`, () => {
    const c = api.buildShape(shape, 1);
    const e = api.extent(c);
    assert.ok(e.w > 0 && e.h > 0);
    c.step(30);
    const cp = Math.cos(c.tilt);
    const sp = Math.sin(c.tilt);
    const inside = (x, y, z, theta) => {
      const sx = x * Math.cos(theta) + z * Math.sin(theta);
      const z1 = -x * Math.sin(theta) + z * Math.cos(theta);
      const sy = -(y * cp + z1 * sp);
      assert.ok(Math.abs(sx - e.cx) <= e.w / 2 + 1e-6, `x ${sx}`);
      assert.ok(Math.abs(sy - e.cy) <= e.h / 2 + 1e-6, `y ${sy}`);
    };
    for (const theta of [Math.PI / 4 - api.SWAY, Math.PI / 4 + api.SWAY]) {
      for (let i = 0; i < c.n; i++) {
        inside(c.x[i], c.y[i], c.z[i], theta);
      }
      for (const b of c.solids) {
        for (let k = 0; k < 8; k++) {
          inside(b.x + (k & 1 ? b.sx : -b.sx) / 2,
                 b.y + (k & 2 ? b.sy : -b.sy) / 2,
                 b.z + (k & 4 ? b.sz : -b.sz) / 2, theta);
        }
      }
    }
  });

  test(`${shape}: fewer packets on a smaller budget`, () => {
    const full = api.buildShape(shape, 1);
    const small = api.buildShape(shape, 0.35);
    assert.ok(small.n < full.n * 0.75, `${small.n} of ${full.n}`);
  });
}

test('the view sways about the corner, never past a side', () => {
  for (let t = 0; t < 200; t += 0.7) {
    const a = api.viewAngle({period: 70, spin: 0.6}, t);
    assert.ok(a > 0.2 && a < Math.PI / 2 - 0.2, `${a}`);
  }
});

test('colours parse and shade lightest on top in both themes', () => {
  assert.deepEqual(api.parseColor('#f6f6f3', [0, 0, 0]), [246, 246, 243]);
  assert.deepEqual(api.parseColor('#fff', [0, 0, 0]), [255, 255, 255]);
  assert.deepEqual(api.parseColor('rgb(1, 2, 3)', [0, 0, 0]), [1, 2, 3]);
  assert.deepEqual(api.parseColor('nonsense', [9, 9, 9]), [9, 9, 9]);
  const lum = (css) => api.luminance(
    css.match(/\d+/g).map(Number));
  for (const [ink, paper] of [[[17, 17, 17], [246, 246, 243]],
                              [[242, 241, 236], [17, 17, 17]]]) {
    const f = api.shades(ink, paper);
    assert.ok(lum(f.top) > lum(f.left), 'top over left');
    assert.ok(lum(f.left) > lum(f.right), 'left over right');
    // Fog takes every face towards the paper.
    const far = api.shades(ink, paper, 0.5);
    const d = (c) => Math.abs(lum(c) - api.luminance(paper));
    assert.ok(d(far.right) < d(f.right));
  }
});

// The scenes' view as a Put: screen x, y and depth.
function isoPut(x, y, z) {
  const p = api.ISO;
  return [x * p.ex[0] + y * p.ey[0] + z * p.ez[0],
          x * p.ex[1] + y * p.ey[1] + z * p.ez[1], z - x - y];
}

test('a mesh: a chamfered box, every edge between two faces', () => {
  const m = api.mesh({sx: 2, sy: 1, sz: 1, chamfer: 0.1, hatch: 0.1});
  assert.equal(m.p.length, 24 * 3);
  // 6 sides, 12 chamfers, 8 corners; Euler: 24 - 48 + 26 = 2.
  assert.equal(m.faces.length, 26);
  assert.equal(m.edges.length, 48);
  assert.deepEqual(m.faces.map((f) => f.v.length).sort().join(''),
                   '3'.repeat(8) + '4'.repeat(18));
  for (const e of m.edges) {
    assert.notEqual(e.f0, e.f1);
  }
  for (let i = 0; i < 24; i++) {
    assert.ok(Math.abs(m.p[i * 3]) <= 1 + 1e-6);
    assert.ok(Math.abs(m.p[i * 3 + 1]) <= 0.5 + 1e-6);
  }
  // Every corner of a face is in its plane.
  for (const f of m.faces) {
    const d = f.v.map((i) => m.p[i * 3] * f.n[0] + m.p[i * 3 + 1] * f.n[1]
                      + m.p[i * 3 + 2] * f.n[2]);
    for (const x of d) {
      assert.ok(Math.abs(x - d[0]) < 1e-5, `${d}`);
    }
  }
  // The chamfer is never more than 0.3 of the thinnest side.
  const thin = api.mesh({sx: 1, sy: 0.1, sz: 1, chamfer: 0.2, hatch: 0.1});
  const xs = Array.from(thin.p).filter((_, i) => i % 3 === 0);
  assert.ok(Math.abs(Math.max(...xs.filter((x) => x < 0.5)) - 0.47) < 1e-5);
});

test('shading: the top clear, z hatched, x cross-hatched', () => {
  assert.equal(api.toneOf(1), api.CLEAR);
  assert.equal(api.toneOf(2), api.HATCH);
  assert.equal(api.toneOf(0), api.CROSS);
  const one = api.hatchLines(1, 0.5, 0.1, false);
  const two = api.hatchLines(1, 0.5, 0.1, true);
  assert.ok(one.length > 10);
  assert.equal(two.length, 2 * one.length);
  for (const [u0, v0, u1, v1] of two) {
    for (const [u, v] of [[u0, v0], [u1, v1]]) {
      assert.ok(Math.abs(u) <= 1 + 1e-9 && Math.abs(v) <= 0.5 + 1e-9);
    }
    // Diagonal: as far along u as along v.
    assert.ok(Math.abs(Math.abs(u1 - u0) - Math.abs(v1 - v0)) < 1e-9);
  }
  const m = api.mesh({sx: 1, sy: 1, sz: 1, chamfer: 0.1, hatch: 0.1});
  const side = (axis, sign) => m.faces.find((f) => f.n[axis] === sign);
  assert.equal(side(1, 1).hatch.length, 0);
  assert.ok(side(0, 1).hatch.length > side(2, -1).hatch.length);
  assert.ok(side(2, -1).hatch.length > 0);
  // Hatch lines lie on their face.
  const right = side(0, 1).hatch;
  for (let i = 0; i < right.length; i += 3) {
    assert.ok(Math.abs(right[i] - 0.5) < 1e-6);
  }
  // A ruled top: 5 + 1 lines for 6 by 2 tiles.
  const tray = api.mesh({sx: 6, sy: 0.3, sz: 2, chamfer: 0.05, hatch: 0.1,
                         tiles: [6, 2]});
  assert.equal(tray.faces.find((f) => f.n[1] === 1).hatch.length, 6 * 6);
});

test('a prism: a wall and its battlements as one closed solid', () => {
  // A wall 4 wide and 2 high with one merlon 1 wide in the middle.
  const profile = [[-2, -1], [2, -1], [2, 1], [0.5, 1], [0.5, 2],
                   [-0.5, 2], [-0.5, 1], [-2, 1]];
  const m = api.prism({profile, sx: 0.6, chamfer: 0.1, hatch: 0.1});
  const n = profile.length;
  assert.equal(m.p.length, 4 * n * 3);
  // Two faces, and a chamfer, a rim and a chamfer for each side.
  assert.equal(m.faces.length, 2 + 3 * n);
  // Closed: every edge joins two faces, and Euler's count holds.
  for (const e of m.edges) {
    assert.notEqual(e.f0, e.f1);
  }
  assert.equal(4 * n - m.edges.length + m.faces.length, 2);
  // Given clockwise, it is the same solid.
  const back = api.prism({profile: [...profile].reverse(), sx: 0.6,
                          chamfer: 0.1, hatch: 0.1});
  assert.equal(back.faces.length, m.faces.length);
  // In the scenes' view the front (+x) is in sight, the back is not.
  const front = api.facing(m, isoPut);
  m.faces.forEach((f, i) => {
    const towards = f.n[0] + f.n[1] - f.n[2];
    if (Math.abs(towards) > 1e-6) {
      assert.equal(front[i], towards > 0, `${f.n}`);
    }
  });
  // The front's hatching stays on it and inside the outline.
  const face = m.faces.find((f) => f.n[0] === 1);
  assert.ok(face.hatch.length > 0);
  for (let i = 0; i < face.hatch.length; i += 3) {
    const [x, y, z] = face.hatch.slice(i, i + 3);
    assert.ok(Math.abs(x - 0.3) < 1e-6);
    assert.ok(y <= (Math.abs(z) <= 0.4 + 1e-6 ? 1.9 : 0.9) + 1e-6,
              `${y} at ${z}`);
  }
});

test('hatching meets across two rectangles side by side', () => {
  const whole = api.hatchRect(0, 2, 0, 1, 0.1, false);
  const halves = [...api.hatchRect(0, 1, 0, 1, 0.1, false),
                  ...api.hatchRect(1, 2, 0, 1, 0.1, false)];
  const len = (ls) => ls.reduce(
    (s, l) => s + Math.hypot(l[2] - l[0], l[3] - l[1]), 0);
  assert.ok(Math.abs(len(whole) - len(halves)) < 0.1);
});

test('the faces in sight are the top, the left and the right', () => {
  const m = api.mesh({sx: 1, sy: 1, sz: 1, chamfer: 0.1, hatch: 0.1});
  const front = api.facing(m, isoPut);
  m.faces.forEach((f, i) => {
    // In sight when its normal points at the viewer.
    const towards = f.n[0] + f.n[1] - f.n[2];
    if (Math.abs(towards) > 1e-6) {
      assert.equal(front[i], towards > 0, `${f.n}`);
    }
  });
  // Three sides, the three chamfers between them and four corners;
  // six more chamfers are edge on.
  const seen = front.filter(Boolean).length;
  assert.ok(seen >= 10 && seen <= 16, `${seen}`);
});

test('the projection shows top, left (-z) and right (+x) faces', () => {
  const p = api.projection(Math.PI / 4, Math.PI / 6);
  // +x runs right and down, -z left and down, +y up.
  assert.ok(p.ex[0] > 0 && p.ex[1] > 0);
  assert.ok(-p.ez[0] < 0 && -p.ez[1] > 0);
  assert.ok(p.ey[1] < 0);
  assert.ok(Math.abs(api.cubeWidth(p) - Math.SQRT2) < 1e-9);
});

test('FWL tokens: keywords, actions, fields, numbers, comments', () => {
  const kinds = (line) => Object.fromEntries(
    api.fwlTokens(line).filter(([c]) => c).map(([c, t]) => [t, c]));
  const a = kinds('drop if pkt.src_ip in corporate_blocklist # why');
  assert.equal(a.drop, 'e-tok-drop');
  assert.equal(a.if, 'e-tok-keyword');
  assert.equal(a['pkt.src_ip'], 'e-tok-field');
  assert.equal(a['# why'], 'e-tok-comment');
  assert.equal(a.corporate_blocklist, undefined);
  const b = kinds('remember pkt.src_ip in banned limited by '
                  + 'rate_limit(100, per=src_ip)');
  assert.equal(b.remember, 'e-tok-action');
  assert.equal(b.rate_limit, 'e-tok-func');
  assert.equal(b['100'], 'e-tok-number');
  assert.equal(b['='], 'e-tok-op');
  const c = kinds('@tc_egress(pods)');
  assert.equal(c['@tc_egress'], 'e-tok-hook');
  const d = kinds('allow if pkt.proto == tcp and pkt.dst_port == 22');
  assert.equal(d.allow, 'e-tok-allow');
  assert.equal(d.tcp, 'e-tok-const');
  assert.equal(d['=='], 'e-tok-op');
  // The tokens put the line back together.
  for (const s of api.SCENE_ORDER) {
    for (const line of s.lines) {
      assert.equal(api.fwlTokens(line).map(([, t]) => t).join(''), line);
    }
  }
});

// The lines of a scene's last rule say its verdict.
function decides(line, verdict) {
  const text = line.trim();
  if (verdict === 'drop') {
    return /^(default )?drop\b/.test(text);
  }
  return /^(default )?allow\b|^redirect\b/.test(text);
}

for (const scene of api.SCENE_ORDER) {
  test(`${scene.id}: every line is copied from ${scene.source}`,
       {skip: NO_F}, () => {
    const doc = fs.readFileSync(path.join(F_ROOT, scene.source), 'utf8')
      .split('\n');
    for (const line of scene.lines) {
      if (line !== '') {
        assert.ok(doc.includes(line), `not in ${scene.source}: ${line}`);
      }
    }
  });

  test(`${scene.id}: rules, places and verdicts agree`, () => {
    const ids = new Set(scene.nodes.map((n) => n.id));
    for (const [name, lines] of Object.entries(scene.rules)) {
      for (const i of lines) {
        assert.ok(scene.lines[i]?.trim(), `${name}: line ${i} is empty`);
      }
    }
    for (const p of scene.packets) {
      assert.ok(ids.has(p.from) && ids.has(p.to), `${p.from} ${p.to}`);
      for (const r of p.rules) {
        assert.ok(scene.rules[r], `no rule ${r}`);
      }
      const last = scene.rules[p.rules[p.rules.length - 1]];
      assert.ok(decides(scene.lines[last[0]], p.verdict),
                `${p.verdict} by: ${scene.lines[last[0]]}`);
    }
  });

  test(`${scene.id}: packets fit the loop and take turns at the gate`,
       () => {
    const g = scene.gate;
    const sorted = [...scene.packets].sort((a, b) => a.at - b.at);
    let free = -Infinity;
    let rule = '';
    for (const p of sorted) {
      const from = scene.nodes.find((n) => n.id === p.from);
      const to = scene.nodes.find((n) => n.id === p.to);
      const t1 = Math.hypot(g.x - from.x, g.y - from.y) / api.SPEED;
      const t2 = Math.hypot(to.x - g.x, to.y - g.y) / api.SPEED;
      const held = (p.hold ?? api.HOLD) * p.rules.length;
      assert.ok(p.at - (p.queued ?? 0) - t1 >= 0,
                `${p.at} leaves before the loop starts`);
      const end = p.at + held + (p.verdict === 'drop' ? api.FADE : t2);
      assert.ok(end <= scene.period, `${p.at} ends at ${end}`);
      // A burst may share the gate when the same rule decides.
      const same = p.rules.join() === rule;
      assert.ok(same || p.at >= free - 1e-9,
                `${p.at} reaches the gate while it is busy until ${free}`);
      free = p.at + held;
      rule = p.rules.join();
    }
  });

  test(`${scene.id}: no two packets in view overlap`, () => {
    // Distances in the unit square, x scaled to the stage's 22 by 12.5
    // units, against the gap a queue keeps.
    const min = api.GAP * 0.9;
    for (let t = 0; t < scene.period; t += 0.01) {
      const ps = api.sceneState(scene, t).packets
        .filter((p) => p.alpha > 0.3);
      for (let i = 0; i < ps.length; i++) {
        for (let j = i + 1; j < ps.length; j++) {
          const d = Math.hypot((ps[i].x - ps[j].x) * 22 / 12.5,
                               ps[i].y - ps[j].y);
          assert.ok(d >= min, `at ${t.toFixed(2)}: ${d.toFixed(3)} apart`);
        }
      }
    }
  });

  test(`${scene.id}: a queued packet is at the gate when it is decided`,
       () => {
    for (const p of scene.packets) {
      const st = api.sceneState(scene, p.at + 1e-3);
      assert.ok(st.packets.some((q) => Math.hypot(
        q.x - scene.gate.x, q.y - scene.gate.y) < 1e-2),
                `${p.at}: nobody at the gate`);
    }
  });

  test(`${scene.id}: a tick at each decision, the rule lit there`, () => {
    const ticks = api.decisions(scene);
    assert.equal(ticks.length, scene.packets.length);
    let last = -Infinity;
    for (const d of ticks) {
      assert.ok(d.t > 0 && d.t < scene.period, `${d.t}`);
      assert.ok(d.t >= last);
      last = d.t;
      const p = scene.packets[d.packet];
      const st = api.sceneState(scene, d.t);
      assert.equal(st.active.rule, p.rules[p.rules.length - 1]);
      assert.equal(st.active.verdict, p.verdict);
    }
  });

  test(`${scene.id}: stepping visits every decision, then wraps`, () => {
    const ticks = api.decisions(scene);
    let t = 0;
    const seen = [];
    for (let k = 0; k < ticks.length; k++) {
      t = api.nextStop(scene, t);
      seen.push(t);
    }
    // Bursts closer than a millisecond count as one stop.
    assert.deepEqual(seen.map((x) => x.toFixed(6)),
                     ticks.map((d) => d.t.toFixed(6)));
    const next = api.nextStop(scene, t);
    assert.ok(Math.abs(next - (scene.period + ticks[0].t)) < 1e-9);
    // Many loops in, it still lands on a tick of that loop.
    const far = api.nextStop(scene, 7 * scene.period + 0.01);
    assert.ok(Math.abs(far - (7 * scene.period + ticks[0].t)) < 1e-9);
  });

  test(`${scene.id}: the tally counts each packet once a loop`, () => {
    const end = api.sceneState(scene, scene.period - 1e-6);
    const drops = scene.packets.filter((p) => p.verdict === 'drop').length;
    assert.equal(end.dropped, drops);
    assert.equal(end.allowed, scene.packets.length - drops);
    const start = api.sceneState(scene, 0);
    assert.equal(start.allowed + start.dropped, 0);
  });

  test(`${scene.id}: the still shows a deciding line`, () => {
    const state = api.sceneState(scene, scene.still);
    assert.ok(state.active, 'a rule is acting at the still');
    assert.ok(state.active.lines.length > 0);
  });
}

test('only a packet leaving the gate allowed is marked passed', () => {
  for (const scene of Object.values(api.SCENES)) {
    let passed = 0;
    for (let t = 0; t < 30; t += 0.25) {
      for (const p of api.sceneState(scene, t).packets) {
        assert.ok(!(p.pass && p.red));
        passed += p.pass ? 1 : 0;
      }
    }
    if (scene.packets.some((p) => p.verdict === 'pass')) {
      assert.ok(passed > 0, 'an allowed packet shows as passed');
    }
  }
});

test('a table shows the packets it counts, then the entry it stores', () => {
  const scene = api.SCENES.ban;
  const cells = (t) => api.sceneState(scene, t).trays.get('banned') ?? [];
  assert.deepEqual(cells(1.0), []);
  assert.deepEqual(cells(2.1), ['count']);
  const ban = scene.packets.find((q) => q.rules.length === 2);
  const after = cells(ban.at + 2 * api.HOLD);
  assert.equal(after.at(-1), 'red');
  assert.equal(after.filter((c) => c === 'count').length, 6);
  // Later packets are counted after the entry, which keeps its cell.
  const end = cells(scene.period - 0.1);
  assert.deepEqual(end.slice(0, after.length), after);
  assert.equal(end.length, 9);
  assert.ok(end.length <= 12, 'fits the tray');
});

test('a dropped packet turns red at its last rule', () => {
  const scene = api.SCENES.ban;
  const p = scene.packets.find((q) => q.rules.length === 2);
  const at = (k) => api.sceneState(scene, p.at + k);
  assert.equal(at(0.1).active.rule, 'remember');
  assert.equal(at(0.1).active.verdict, 'next');
  assert.equal(at(api.HOLD + 0.1).active.rule, 'drop');
  assert.equal(at(api.HOLD + 0.1).active.verdict, 'drop');
  assert.equal(at(api.HOLD + 0.1).marks.get('flood'), true);
  assert.equal(at(0.1).marks.get('flood'), undefined);
});
