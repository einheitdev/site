// The XDP driver finder (src/components/xdp/finder.ts) against the
// committed data (static/data/xdp-drivers.json): what a visitor types
// finds the right driver first, capabilities read at a kernel, and
// the verdict for f. Run with `npm test`.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import ts from 'typescript';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(HERE, '..', 'src', 'components', 'xdp', 'finder.ts');
const DATA = path.join(HERE, '..', 'static', 'data', 'xdp-drivers.json');

const js = ts.transpileModule(fs.readFileSync(SRC, 'utf8'), {
  compilerOptions: {target: ts.ScriptTarget.ES2020,
                    module: ts.ModuleKind.ESNext},
}).outputText;
const f = await import(
  `data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
const data = JSON.parse(fs.readFileSync(DATA, 'utf8'));
const byId = (id) => data.drivers.find((d) => d.id === id);
const at = (v) => f.kernelIndex(data, v);

const FIRST = [
  ['Intel X710', 'i40e'],
  ['i40e', 'i40e'],
  ['Mellanox ConnectX-5', 'mlx5_core'],
  ['ConnectX-5', 'mlx5_core'],
  ['RTL8125', 'r8169'],
  ['virtio', 'virtio_net'],
  ['igc', 'igc'],
  ['I226', 'igc'],
  ['veth', 'veth'],
  ['bnxt', 'bnxt_en'],
  ['ice', 'ice'],
  ['E810', 'ice'],
  ['ena', 'ena'],
  ['RK3588', 'stmmac'],
];

for (const [query, id] of FIRST) {
  test(`"${query}" finds ${id} first`, () => {
    const got = f.search(data, query);
    assert.ok(got.length, `nothing for ${query}`);
    assert.equal(got[0].id, id);
  });
}

test('an empty query finds nothing; every word must match', () => {
  assert.deepEqual(f.search(data, '  '), []);
  assert.deepEqual(f.search(data, 'i40e zzzzqqq'), []);
});

test('the kernel index is the release, or the nearest older one', () => {
  assert.equal(data.kernels[at('6.12')], '6.12');
  assert.equal(data.kernels[at('4.8')], '4.8');
  assert.equal(at('99.0'), data.kernels.length - 1);
});

test('a capability reads with since and added-in', () => {
  const igc = byId('igc');
  assert.deepEqual(f.capState(data, igc.c.native, at('6.12')),
                   {has: true, since: '5.13'});
  assert.deepEqual(f.capState(data, igc.c.native, at('5.10')),
                   {has: false, later: '5.13'});
  assert.deepEqual(f.capState(data, byId('r8169').c.native, at('6.12')),
                   {has: false});
});

test('valueAt walks the change points', () => {
  assert.equal(f.valueAt([2, 1, 5, 0], 1), 0);
  assert.equal(f.valueAt([2, 1, 5, 0], 2), 1);
  assert.equal(f.valueAt([2, 1, 5, 0], 4), 1);
  assert.equal(f.valueAt([2, 1, 5, 0], 9), 0);
  assert.equal(f.valueAt(undefined, 3), 0);
});

test('the verdicts for f', () => {
  const k = at('6.12');
  assert.equal(f.verdict(data, byId('mlx5_core'), k).kind, 'full');
  assert.equal(f.verdict(data, byId('i40e'), k).kind, 'full');
  assert.equal(f.verdict(data, byId('r8169'), k).kind, 'generic');
  assert.equal(f.verdict(data, byId('mlx5_core'), at('6.1')).kind,
               'old-kernel');
});

test('a verdict that is not routing at full speed exists in the data', () => {
  // A driver with native XDP and no ndo_xdp_xmit: f filters at full
  // speed on it but cannot route out of it.
  const k = data.kernels.length - 1;
  const kinds = new Set(data.drivers.map((d) => f.verdict(data, d, k).kind));
  assert.ok(kinds.has('full') && kinds.has('generic'));
});

test('every distribution names a kernel in the data', () => {
  for (const d of f.DISTROS) {
    assert.ok(data.kernels.includes(d.kernel), d.label);
  }
});

test('copy has no em dashes', () => {
  const page = fs.readFileSync(
    path.join(HERE, '..', 'src', 'pages', 'xdp-drivers.tsx'), 'utf8');
  const lib = fs.readFileSync(SRC, 'utf8');
  assert.ok(!page.includes('—') && !lib.includes('—'));
});

test('feature names follow the kernel bits', () => {
  assert.deepEqual(f.featureNames(data, 1 | 4 | 8),
                   ['BASIC', 'NDO_XMIT', 'XSK_ZEROCOPY']);
});

test('presentRange is the first and the last release', () => {
  const r = f.presentRange(data, byId('mlx5_core'));
  assert.equal(r[0], '4.8');
  assert.equal(r[1], data.kernels[data.kernels.length - 1]);
});
