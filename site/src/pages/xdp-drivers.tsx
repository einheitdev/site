import React, {useEffect, useMemo, useState} from 'react';
import Layout from '@theme/Layout';
import Link from '@docusaurus/Link';
import useBaseUrl from '@docusaurus/useBaseUrl';
import {Label, More} from '@site/src/components/Brand';
import {
  DISTROS, F_MIN_KERNEL, XdpData, XdpDriver, capState, featureNames,
  kernelIndex, presentRange, search, valueAt, verdict, versionNumber,
} from '@site/src/components/xdp/finder';

// /xdp-drivers/: which XDP a network driver has in a kernel, and what
// that means for f. The data is static/data/xdp-drivers.json, read
// from the kernel source by tools/xdp_drivers.py; the logic is
// src/components/xdp/finder.ts; what f needs is f's src/bpf_loader.cc
// (native, then generic) and docs/install.md (Linux 6.6).

const PERF = '/benchmarks/performance/';

// Drivers f has run on: docs/performance.md.
const MEASURED: Record<string, React.ReactNode> = {
  mlx5_core: (
    <>
      Measured: f&apos;s benchmark rig, an Orange Pi 5 Plus with a ConnectX
      10 GbE card (<Link to={PERF}>performance</Link>).
    </>
  ),
  igb: (
    <>
      Run on the benchmark rig while tuning it (
      <Link to={PERF}>performance</Link>), not benchmarked.
    </>
  ),
};

const EXAMPLES = ['Intel X710', 'ConnectX-5', 'RTL8125', 'virtio', 'igc',
                  'RK3588', 'ena', 'veth'];

interface Row {
  cap: string;
  label: string;
  hint: string;
}

const ROWS: Row[] = [
  {cap: 'native', label: 'Native XDP',
   hint: 'The driver runs the program itself, as the packet arrives.'},
  {cap: 'redirect', label: 'XDP_REDIRECT on receive',
   hint: 'Can send a received packet on to another port. f routes so.'},
  {cap: 'xmit', label: 'Redirect target',
   hint: 'Takes packets redirected from other ports (ndo_xdp_xmit).'},
  {cap: 'zc', label: 'AF_XDP zero-copy',
   hint: 'For programs that read packets in user space. f does not.'},
  {cap: 'rxsg', label: 'Multi-buffer (jumbo frames)',
   hint: 'XDP on frames larger than one buffer. f does not use it.'},
];

// The kernel choice: a distribution ("d:debian-13") or a release
// ("k:6.12").
const DEFAULT_CHOICE = 'd:debian-13';

function choiceKernel(choice: string, newest: string): string {
  if (choice.startsWith('k:')) {
    return choice.slice(2);
  }
  const d = DISTROS.find((x) => `d:${x.id}` === choice);
  return d ? d.kernel : newest;
}

function readUrl(): {q: string; choice: string} {
  if (typeof window === 'undefined') {
    return {q: '', choice: DEFAULT_CHOICE};
  }
  const p = new URLSearchParams(window.location.search);
  const k = p.get('kernel');
  const d = p.get('distro');
  let choice = DEFAULT_CHOICE;
  if (d && DISTROS.some((x) => x.id === d)) {
    choice = `d:${d}`;
  } else if (k && /^\d+\.\d+$/.test(k)) {
    choice = `k:${k}`;
  }
  return {q: p.get('q') ?? '', choice};
}

function writeUrl(q: string, choice: string): void {
  const p = new URLSearchParams();
  if (q) {
    p.set('q', q);
  }
  if (choice !== DEFAULT_CHOICE) {
    p.set(choice.startsWith('d:') ? 'distro' : 'kernel', choice.slice(2));
  }
  const s = p.toString();
  window.history.replaceState(
    null, '', `${window.location.pathname}${s ? `?${s}` : ''}`);
}

function CapValue({data, points, k}: {
  data: XdpData;
  points?: number[];
  k: number;
}): React.ReactElement {
  const s = capState(data, points, k);
  if (s.has) {
    return (
      <span className="e-xdp__yes">
        Yes{s.since && <span className="e-xdp__since">, since {s.since}</span>}
      </span>
    );
  }
  return (
    <span className="e-xdp__no">
      No{s.later && <span className="e-xdp__since">, added in {s.later}</span>}
    </span>
  );
}

function Devices({d}: {d: XdpDriver}): React.ReactElement | null {
  const [all, setAll] = useState(false);
  const names = d.n;
  if (!names.length) {
    return null;
  }
  const shown = all ? names : names.slice(0, 10);
  return (
    <p className="e-xdp__devices">
      <span className="e-xdp__key">Covers</span>{' '}
      {shown.join(', ')}
      {names.length > shown.length && (
        <>
          {' '}
          <button type="button" className="e-xdp__more"
                  onClick={() => setAll(true)}>
            and {names.length - shown.length} more
          </button>
        </>
      )}
    </p>
  );
}

function Result({data, d, k}: {
  data: XdpData;
  d: XdpDriver;
  k: number;
}): React.ReactElement {
  const v = verdict(data, d, k);
  const range = presentRange(data, d);
  const declared = valueAt(d.x, k);
  const kernel = data.kernels[k];
  const declares = versionNumber(kernel) >= versionNumber('6.3');
  const source = `https://elixir.bootlin.com/linux/v${
    range && !valueAt(d.c.present, k) ? range[1] : kernel
  }/source/drivers/net/${d.p}`;
  return (
    <article className="e-xdp__result">
      <header className="e-xdp__head">
        <h3 className="e-xdp__name"><code>{d.id}</code></h3>
        <p className="e-xdp__title">{d.t || d.d}</p>
      </header>
      {MEASURED[d.id] && (
        <p className="e-xdp__measured">{MEASURED[d.id]}</p>
      )}
      <Devices d={d} />
      <table className="e-xdp__caps">
        <tbody>
          {ROWS.map((r) => (
            <tr key={r.cap}>
              <th scope="row">
                {r.label}
                <span className="e-xdp__hint">{r.hint}</span>
              </th>
              <td><CapValue data={data} points={d.c[r.cap]} k={k} /></td>
            </tr>
          ))}
          {declares && (
            <tr>
              <th scope="row">
                Declared <code>xdp_features</code>
                <span className="e-xdp__hint">
                  What the driver tells the kernel it can do (6.3 and later).
                </span>
              </th>
              <td className="e-xdp__features">
                {declared
                  ? featureNames(data, declared).join(' ')
                  : <span className="e-xdp__no">None</span>}
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {d.dis?.includes(k) && (
        <p className="e-xdp__note">
          Its declared features and its code disagree on native XDP in this
          release; this page follows the declaration.
        </p>
      )}
      <div className={`e-xdp__verdict e-xdp__verdict--${v.kind}`}>
        <p className="e-xdp__verdict-title">
          <span className="e-xdp__f">f</span> {v.title}
        </p>
        <p className="e-xdp__verdict-text">{v.text}</p>
      </div>
      <p className="e-xdp__meta">
        {range && <>In Linux {range[0]} to {range[1]}. </>}
        <a href={source} rel="noopener">drivers/net/{d.p}</a>
        {d.g?.length ? <> with {d.g.join(', ')}</> : null}
      </p>
    </article>
  );
}

function Finder(): React.ReactElement {
  const url = useBaseUrl('/data/xdp-drivers.json');
  const [data, setData] = useState<XdpData | null>(null);
  const [error, setError] = useState(false);
  const [q, setQ] = useState('');
  const [choice, setChoice] = useState(DEFAULT_CHOICE);
  useEffect(() => {
    const init = readUrl();
    setQ(init.q);
    setChoice(init.choice);
    fetch(url)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(setData)
      .catch(() => setError(true));
  }, [url]);
  useEffect(() => {
    if (data) {
      writeUrl(q, choice);
    }
  }, [q, choice, data]);
  const newest = data ? data.kernels[data.kernels.length - 1] : '';
  const kernel = choiceKernel(choice, newest);
  const k = data ? kernelIndex(data, kernel) : 0;
  const results = useMemo(
    () => (data ? search(data, q, 12) : []), [data, q]);
  const distro = DISTROS.find((x) => `d:${x.id}` === choice);
  const old = kernel && versionNumber(kernel) < versionNumber(F_MIN_KERNEL);
  return (
    <div className="e-xdp">
      <form className="e-xdp__form" role="search"
            onSubmit={(e) => e.preventDefault()}>
        <label className="e-xdp__field e-xdp__field--q">
          <span className="e-xdp__key">Card, chip or driver</span>
          <input type="search" value={q} autoComplete="off"
                 spellCheck={false} placeholder="Intel X710, i40e, RTL8125"
                 onChange={(e) => setQ(e.target.value)} />
        </label>
        <label className="e-xdp__field">
          <span className="e-xdp__key">Kernel</span>
          <select value={choice} onChange={(e) => setChoice(e.target.value)}>
            <optgroup label="Distribution">
              {DISTROS.map((x) => (
                <option key={x.id} value={`d:${x.id}`}>
                  {x.label}: Linux {x.kernel}
                </option>
              ))}
            </optgroup>
            <optgroup label="Linux release">
              {(data ? [...data.kernels].reverse() : [newest || '7.3']).map(
                (v, i) => (
                  <option key={v} value={`k:${v}`}>
                    Linux {v}{i === 0 ? ', the newest' : ''}
                  </option>
                ))}
            </optgroup>
          </select>
        </label>
      </form>
      <p className="e-xdp__examples">
        <span className="e-xdp__key">Try</span>
        {EXAMPLES.map((x) => (
          <button key={x} type="button" className="e-xdp__chip"
                  onClick={() => setQ(x)}>
            {x}
          </button>
        ))}
      </p>
      {distro?.note && <p className="e-xdp__note">{distro.note}</p>}
      {old && (
        <p className="e-xdp__note">
          f needs Linux {F_MIN_KERNEL} or later
          (<Link to="/docs/install/">installing f</Link>). The answers below
          are still what the driver has in Linux {kernel}.
        </p>
      )}
      <div aria-live="polite">
        {error && (
          <p className="e-xdp__empty">
            The driver data could not be loaded. It is
            at <a href={url}>{url}</a>.
          </p>
        )}
        {!error && !data && q && <p className="e-xdp__empty">Loading.</p>}
        {data && q.trim() && !results.length && (
          <p className="e-xdp__empty">
            Nothing matches. On the box, <code>ethtool -i eth0</code> prints
            the driver&apos;s name (<code>driver: igc</code>), and{' '}
            <code>lspci -k</code> the card and the driver it uses.
          </p>
        )}
        {data && results.length > 0 && (
          <p className="e-xdp__count">
            {results.length === 12 ? 'The 12 best' : results.length}{' '}
            {results.length === 1 ? 'driver matches' : 'drivers match'},
            in Linux {data.kernels[k]}.
          </p>
        )}
        {data && results.map((d) => (
          <Result key={d.id} data={data} d={d} k={k} />
        ))}
      </div>
    </div>
  );
}

export default function XdpDrivers(): React.ReactElement {
  return (
    <Layout
      title="XDP network card and driver finder"
      description={'Which XDP a Linux network driver supports, by kernel '
        + 'and distribution: native XDP, redirect, AF_XDP zero-copy and '
        + 'multi-buffer, read from the kernel source, and whether f, an '
        + 'eBPF/XDP firewall, runs fast on it.'}>
      <main className="e-page">
        <header className="e-hero e-hero--short">
          <div className="e-wrap">
            <Label>Hardware</Label>
            <h1 className="e-hero__title e-hero__title--product">
              Will f run fast on your network card?
            </h1>
            <p className="e-hero__lead">
              f is an XDP firewall: it is fastest where the network
              card&apos;s driver runs it. Type your card, chip or driver and
              pick your distribution or kernel, to see what XDP that driver
              has and since when.
            </p>
          </div>
        </header>

        <section className="e-section e-section--tight">
          <div className="e-wrap">
            <Finder />
          </div>
        </section>

        <section className="e-section">
          <div className="e-wrap">
            <Label index="01">Native and generic</Label>
            <h2 className="e-h2">Where in the kernel the firewall runs.</h2>
            <div className="e-cells">
              <div className="e-cell">
                <h3>Native XDP</h3>
                <p>
                  The network card&apos;s driver runs f as each packet comes
                  off the card, before the kernel has built anything for it.
                  A dropped packet costs almost nothing, and a routed one
                  never touches the rest of the network stack. This is where
                  f&apos;s numbers come from: 3.87 million packets a second
                  routed at 64 bytes on a small ARM board.
                </p>
                <More to={PERF}>Performance</More>
              </div>
              <div className="e-cell">
                <h3>Generic XDP</h3>
                <p>
                  Any interface can run XDP in generic mode, but only after
                  the kernel has made its socket buffer for the packet, which
                  is most of the work native XDP skips. It works, and every
                  rule is the same, but it is slow. Many home-lab cards are
                  here: the Realtek RTL8125 2.5 GbE, for one, has no native
                  XDP at all.
                </p>
              </div>
              <div className="e-cell">
                <h3>Redirect targets</h3>
                <p>
                  To route between ports at XDP speed, the port a packet
                  leaves by must take packets redirected from another
                  (<code>ndo_xdp_xmit</code>). A driver can run XDP natively
                  and still not be a redirect target; then f filters on it at
                  full speed, but cannot route out of it.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="e-section">
          <div className="e-wrap e-split">
            <div>
              <Label index="02">What f needs</Label>
              <h2 className="e-h2">Linux 6.6, and native XDP to be fast.</h2>
              <More to="/docs/install/">Installing f</More>
            </div>
            <div className="e-prose e-xdp__needs">
              <p>
                <strong>Linux {F_MIN_KERNEL} or later.</strong> Debian 13
                (6.12) is the distribution f is built and tested on.
              </p>
              <p>
                <strong>Native XDP where the driver has it, generic where it
                does not.</strong> f attaches each zone&apos;s program in
                native mode first, and if the driver refuses, attaches it in
                generic mode by itself and logs <code>native XDP
                unavailable, attached in generic (SKB) mode</code>. The{' '}
                <code>MODE</code> column of <code>einheit-f show
                zones</code> says which each port got.
              </p>
              <p>
                <strong>A redirect target for routing.</strong>{' '}
                <code>redirect to &lt;zone&gt;</code> forwards with{' '}
                <code>XDP_REDIRECT</code> to the other zone&apos;s port. From
                a native port, that port&apos;s driver must have{' '}
                <code>ndo_xdp_xmit</code>: without it the kernel drops the
                frame, and f does not hand it to the network stack instead.
                From a port in generic mode, any port can be the target.
              </p>
              <p>
                <strong>Single-buffer frames.</strong> f&apos;s programs do
                not use multi-buffer XDP or AF_XDP. On a port with jumbo
                frames, an MTU larger than the driver fits in one buffer, a
                driver can refuse the native attach, and f then runs on it in
                generic mode.
              </p>
            </div>
          </div>
        </section>

        <section className="e-section">
          <div className="e-wrap e-split">
            <div>
              <Label index="03">The data</Label>
              <h2 className="e-h2">Read from the kernel source, not tested.</h2>
            </div>
            <div className="e-prose">
              <p>
                Every driver under <code>drivers/net/</code> in every Linux
                release from 4.8, the first with XDP, to the newest, read
                from its source: native when its <code>ndo_bpf</code>{' '}
                handles <code>XDP_SETUP_PROG</code>, a redirect target when
                it has <code>ndo_xdp_xmit</code>, zero-copy when it handles{' '}
                <code>XDP_SETUP_XSK_POOL</code>. From 6.3, a driver that
                declares its <code>xdp_features</code> is taken at its word.
                The device names are its Kconfig text, its PCI and
                device-tree tables, and a few names vendors sell the parts
                by.
              </p>
              <p>
                It is not tested on hardware. A heuristic can be wrong, a
                driver can support XDP on one chip of a family and not
                another, and a distribution&apos;s kernel is not upstream:
                RHEL in particular backports drivers. The hardware f has
                been measured on is marked. The generator is{' '}
                <a href="https://github.com/einheitdev/site/blob/main/tools/xdp_drivers.py">
                  tools/xdp_drivers.py
                </a>, and its tests hold the spot checks against known facts.
              </p>
            </div>
          </div>
        </section>
      </main>
    </Layout>
  );
}
