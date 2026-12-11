// The docs' highlighting (src/components/tokens.ts, fwlGrammar and
// consoleGrammar, registered with Prism by
// src/theme/prism-include-languages.ts): the FWL grammar reads a policy
// exactly as the code panels' fwlTokens() does, and a terminal session
// has its commands, prompts and verdicts apart.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import Prism from 'prismjs';
import {load} from './packets_bundle.mjs';

const F_ROOT = process.env.F_DIR
  ? path.resolve(process.env.F_DIR)
  : path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..',
              '.f');
const NO_F = fs.existsSync(path.join(F_ROOT, 'docs'))
  ? false : `no checkout of f in ${F_ROOT}: npm run sync, or set F_DIR`;
const api = load();

// The panels' class for each of the grammar's token names.
const CLASS = {
  'comment': 'e-tok-comment', 'string': 'e-tok-string',
  'fwl-hook': 'e-tok-hook', 'variable': 'e-tok-field',
  'number': 'e-tok-number', 'fwl-drop': 'e-tok-drop',
  'fwl-allow': 'e-tok-allow', 'fwl-action': 'e-tok-action',
  'keyword': 'e-tok-keyword', 'constant': 'e-tok-const',
  'function': 'e-tok-func', 'operator': 'e-tok-op',
};

// [class, text] pairs with neighbouring plain text joined.
function joined(tokens) {
  const out = [];
  for (const [cls, text] of tokens) {
    if (!text) {
      continue;
    }
    const last = out[out.length - 1];
    if (!cls && last && !last[0]) {
      last[1] += text;
    } else {
      out.push([cls, text]);
    }
  }
  return out;
}

// A line as the Prism grammar reads it, in the panels' classes.
function byPrism(line) {
  return joined(Prism.tokenize(line, api.fwlGrammar()).map(
    (t) => typeof t === 'string' ? ['', t] : [CLASS[t.type], t.content]));
}

function agrees(line) {
  assert.deepEqual(byPrism(line), joined(api.fwlTokens(line)), line);
}

test('the FWL grammar has a class in the panels for every token', () => {
  for (const name of Object.keys(api.fwlGrammar())) {
    assert.ok(CLASS[name], name);
  }
});

test('the FWL grammar reads what the panels read: every kind of token',
     () => {
  const lines = [
    'table banned {', '  kind = ipv4', '  ttl = 3600', '}',
    '  source = "/var/lib/f/feeds/blocklist.txt"  # the feed',
    '@xdp(eth0)', '@tc_egress(pods)',
    'remember pkt.src_ip in banned if pkt.proto == tcp and pkt.tcp.syn',
    '    and not pkt.tcp.ack limited by rate_limit(100, per=src_ip)',
    'drop if pkt.src_ip in banned', 'default allow', 'allow',
    'allow if conntrack(pkt).state in [established, related]',
    'drop if pkt.src_ip in 10.0.0.0/8 and pkt.dst_port >= 1024',
    'masquerade', 'redirect to wan', 'count dropped_total',
    'allow_all = drop_count(dropping) # words that only contain one',
  ];
  for (const line of lines) {
    agrees(line);
  }
  assert.deepEqual(byPrism('drop if pkt.src_ip in banned'), [
    ['e-tok-drop', 'drop'], ['', ' '], ['e-tok-keyword', 'if'], ['', ' '],
    ['e-tok-field', 'pkt.src_ip'], ['', ' '], ['e-tok-keyword', 'in'],
    ['', ' banned'],
  ]);
});

test('the FWL grammar reads every scene as its panel does', () => {
  for (const scene of api.SCENE_ORDER) {
    if (scene.lang !== 'fwl') {
      continue;
    }
    for (const line of scene.lines) {
      agrees(line);
    }
  }
});

test('the FWL grammar reads every policy of the FWL guide as the panels'
     + ' would', {skip: NO_F}, () => {
  const dir = path.join(F_ROOT, 'docs', 'fwl');
  let blocks = 0;
  for (const name of fs.readdirSync(dir).filter((f) => f.endsWith('.md'))) {
    const text = fs.readFileSync(path.join(dir, name), 'utf8');
    for (const m of text.matchAll(/^```fwl\n([\s\S]*?)^```/gm)) {
      blocks += 1;
      for (const line of m[1].split('\n')) {
        agrees(line);
      }
    }
  }
  assert.ok(blocks > 20, `${blocks} fwl blocks in the guide`);
});

test('a terminal session: commands, prompts and verdicts apart', () => {
  const text = [
    '$ curl -fsSLO \\', '    https://example.org/kind.yaml',
    '$ fwl test --source rules.fw tests/',
    'PASS  ssh.pkt  (SSH reaches the box)',
    '      interpreter  pass',
    'FAIL  telnet.pkt', 'DROPPED by NetworkPolicy demo/web',
    'costs $ 5, no prompt',
  ].join('\n');
  const tokens = Prism.tokenize(text, api.consoleGrammar());
  const kinds = tokens.filter((t) => typeof t !== 'string')
    .map((t) => [t.type, typeof t.content === 'string' ? t.content
      : t.content.map((c) => c.content ?? c).join('')]);
  assert.deepEqual(kinds, [
    ['command', '$ curl -fsSLO \\\n    https://example.org/kind.yaml'],
    ['command', '$ fwl test --source rules.fw tests/'],
    ['pass', 'PASS'], ['fail', 'FAIL'], ['fail', 'DROPPED'],
  ]);
  const first = tokens.find((t) => t.type === 'command');
  assert.equal(first.content[0].type, 'prompt');
  assert.equal(first.content[0].content, '$ ');
});
