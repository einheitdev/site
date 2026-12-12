// The XDP driver finder's logic, apart from React: reading the data
// that tools/xdp_drivers.py writes (static/data/xdp-drivers.json), the
// search, each capability at a kernel, and the verdict for f. No
// imports, so scripts/xdp.test.mjs can load it on its own.

/** One driver as the generator writes it. */
export interface XdpDriver {
  /** The module's name, as `ethtool -i` shows it. */
  id: string;
  /** Its directory under drivers/net/. */
  p: string;
  /** Its Kconfig prompt. */
  t: string;
  /** Its MODULE_DESCRIPTION. */
  d?: string;
  /** The devices and names it covers. */
  n: string[];
  /** Glue modules folded into it (dwmac-rk into stmmac). */
  g?: string[];
  /** Per capability, [kernel index, value, ...] where it changes. */
  c: Record<string, number[]>;
  /** Declared xdp_features bits, as change points. */
  x?: number[];
  /** Kernel indexes where its declaration and its code disagree. */
  dis?: number[];
}

/** The whole file. */
export interface XdpData {
  kernels: string[];
  caps: string[];
  xdpFeatureBits: Record<string, number>;
  drivers: XdpDriver[];
}

/** f's floor: docs/install.md, docs/host-firewall.md. */
export const F_MIN_KERNEL = '6.6';

/** A distribution and the kernel it ships. */
export interface Distro {
  id: string;
  label: string;
  kernel: string;
  note?: string;
}

// As of December 2026. A distribution's kernel is its own build of
// that upstream release; RHEL's carries years of backports.
export const DISTROS: Distro[] = [
  {id: 'debian-13', label: 'Debian 13 (trixie)', kernel: '6.12'},
  {id: 'debian-12', label: 'Debian 12 (bookworm)', kernel: '6.1',
   note: 'Debian 12\'s backports have a 6.12 kernel '
     + '(bookworm-backports), which f can run on.'},
  {id: 'ubuntu-2404', label: 'Ubuntu 24.04 LTS', kernel: '6.8'},
  {id: 'ubuntu-2404-hwe', label: 'Ubuntu 24.04 LTS, HWE (24.04.4)',
   kernel: '6.17'},
  {id: 'ubuntu-2204', label: 'Ubuntu 22.04 LTS', kernel: '5.15'},
  {id: 'ubuntu-2204-hwe', label: 'Ubuntu 22.04 LTS, HWE', kernel: '6.8'},
  {id: 'rhel-10', label: 'RHEL, Rocky, Alma 10', kernel: '6.12',
   note: 'RHEL backports drivers from newer kernels into its own, so a '
     + 'driver often has more than upstream 6.12 shows here.'},
  {id: 'rhel-9', label: 'RHEL, Rocky, Alma 9', kernel: '5.14',
   note: 'RHEL backports drivers from much newer kernels into its 5.14, '
     + 'so upstream 5.14 understates what a RHEL 9 driver has. Read the '
     + 'newer kernels\' answer as what it may have.'},
  {id: 'rpi-os', label: 'Raspberry Pi OS (trixie)', kernel: '6.12',
   note: 'The Raspberry Pi kernel is the Raspberry Pi Foundation\'s own '
     + 'tree of 6.12, with drivers that are not upstream.'},
  {id: 'pve-9', label: 'Proxmox VE 9', kernel: '6.14'},
  {id: 'pve-8', label: 'Proxmox VE 8', kernel: '6.8'},
];

/** "6.12" as a number that sorts: 6012. */
export function versionNumber(v: string): number {
  const [a, b] = v.split('.').map((s) => parseInt(s, 10));
  return a * 1000 + (b || 0);
}

/** The index of kernel `v` in the data, or the nearest older one. */
export function kernelIndex(data: XdpData, v: string): number {
  const want = versionNumber(v);
  let best = 0;
  data.kernels.forEach((k, i) => {
    if (versionNumber(k) <= want) {
      best = i;
    }
  });
  return best;
}

/** Whether a capability holds at kernel index `k`. */
export function valueAt(points: number[] | undefined, k: number): number {
  let v = 0;
  if (!points) {
    return v;
  }
  for (let i = 0; i < points.length; i += 2) {
    if (points[i] > k) {
      break;
    }
    v = points[i + 1];
  }
  return v;
}

/** What one capability looks like at a kernel. */
export interface CapState {
  /** It holds at this kernel. */
  has: boolean;
  /** Has: since which kernel, unbroken. Has not: the next kernel that
   * adds it, if any. */
  since?: string;
  later?: string;
}

/** A capability at kernel index `k`, with since or from when. */
export function capState(data: XdpData, points: number[] | undefined,
                         k: number): CapState {
  const has = valueAt(points, k) === 1;
  if (!points) {
    return {has};
  }
  if (has) {
    let since = 0;
    for (let i = 0; i < points.length && points[i] <= k; i += 2) {
      if (points[i + 1] === 1) {
        since = points[i];
      }
    }
    return {has, since: data.kernels[since]};
  }
  for (let i = 0; i < points.length; i += 2) {
    if (points[i] > k && points[i + 1] === 1) {
      return {has, later: data.kernels[points[i]]};
    }
  }
  return {has};
}

/** The NETDEV_XDP_ACT_* names a bitmask holds, in the kernel's order. */
export function featureNames(data: XdpData, bits: number): string[] {
  return Object.entries(data.xdpFeatureBits)
    .filter(([, b]) => (bits & b) !== 0)
    .map(([name]) => name);
}

/** The first and last kernel a driver is in, or null. */
export function presentRange(data: XdpData,
                             d: XdpDriver): [string, string] | null {
  const pts = d.c.present ?? [];
  if (!pts.length) {
    return null;
  }
  const first = data.kernels[pts[0]];
  const gone = pts.length > 2 ? pts[pts.length - 2] : -1;
  const last = pts[pts.length - 1] === 0
    ? data.kernels[gone - 1] : data.kernels[data.kernels.length - 1];
  return [first, last];
}

export type VerdictKind = 'full' | 'no-target' | 'no-redirect' |
  'generic' | 'absent' | 'old-kernel';

/** What f does on a port of this driver, at a kernel. */
export interface Verdict {
  kind: VerdictKind;
  title: string;
  text: string;
}

/**
 * The verdict for f at kernel index `k`.
 *
 * f attaches each zone's program in native (driver) mode and falls back
 * to generic (SKB) mode where the driver refuses (src/bpf_loader.cc,
 * AttachXdpFallback). `redirect to <zone>` is XDP_REDIRECT through a
 * devmap, which leaves by the egress driver's ndo_xdp_xmit: from a
 * native port, the kernel drops a frame redirected to a port without
 * one (it returns EOPNOTSUPP; the driver counts an XDP exception).
 */
export function verdict(data: XdpData, d: XdpDriver, k: number): Verdict {
  const v = data.kernels[k];
  if (!valueAt(d.c.present, k)) {
    return {kind: 'absent', title: `Not in Linux ${v}`,
            text: 'This driver is not in this kernel release.'};
  }
  if (versionNumber(v) < versionNumber(F_MIN_KERNEL)) {
    return {kind: 'old-kernel', title: `f needs Linux ${F_MIN_KERNEL} or later`,
            text: `Linux ${v} is older than f supports. The rows above `
              + 'still say what the driver has in it.'};
  }
  const native = valueAt(d.c.native, k) === 1;
  const redirect = valueAt(d.c.redirect, k) === 1;
  const xmit = valueAt(d.c.xmit, k) === 1;
  if (!native) {
    return {kind: 'generic', title: 'Generic XDP only: works, but slow',
            text: 'f attaches in generic (SKB) mode by itself and says so. '
              + 'Every rule works, but each packet first gets the kernel\'s '
              + 'socket buffer (an skb), which is the cost native XDP '
              + 'exists to avoid.'};
  }
  if (!redirect) {
    return {kind: 'no-redirect',
            title: 'Native, filters at full speed, but cannot route',
            text: 'Its receive path has no XDP_REDIRECT, so frames f routes '
              + 'from this port to another zone are dropped. It suits a '
              + 'port where f only allows and drops.'};
  }
  if (!xmit) {
    return {kind: 'no-target',
            title: 'Native, filters at full speed, but cannot be routed to',
            text: 'It has no ndo_xdp_xmit, so it cannot be an XDP_REDIRECT '
              + 'target: f routes with XDP_REDIRECT, and the kernel drops a '
              + 'frame redirected to this port from a native one. f does not '
              + 'hand it to the stack instead. It suits a port that f only '
              + 'filters, or one that traffic is never routed out of.'};
  }
  return {kind: 'full', title: 'Native: filters and routes at full speed',
          text: 'f runs in the driver, before the kernel allocates anything '
            + 'for the packet, and can route to and from this port with '
            + 'XDP_REDIRECT.'};
}

/** Lower case, letters and digits only. */
export function squash(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** The vendor directory a driver is in, as a name to search. */
export function vendorOf(d: XdpDriver): string {
  const parts = d.p.split('/');
  return parts[0] === 'ethernet' && parts.length > 1 ? parts[1] : parts[0];
}

interface Field {
  text: string;
  weight: number;
}

const FIELDS = new WeakMap<XdpDriver, Field[]>();

// What a driver is searched by: each name whole, and each of its
// words, so "pi" finds "Raspberry Pi 4". Worked out once per driver.
function fields(d: XdpDriver): Field[] {
  const cached = FIELDS.get(d);
  if (cached) {
    return cached;
  }
  const out: Field[] = [];
  const add = (text: string, weight: number) => {
    out.push({text: squash(text), weight});
    const words = text.split(/[^A-Za-z0-9-]+/).filter(Boolean);
    if (words.length > 1) {
      for (const w of words) {
        out.push({text: squash(w), weight});
      }
    }
  };
  add(d.id, 4);
  (d.g ?? []).forEach((g) => add(g, 2));
  d.n.forEach((n) => add(n, 2));
  add(d.t, 1);
  add(d.d ?? '', 1);
  add(vendorOf(d), 1);
  const fs = out.filter((f) => f.text);
  FIELDS.set(d, fs);
  return fs;
}

/** Whether a driver has native XDP in any release. */
function everNative(d: XdpDriver): boolean {
  const pts = d.c.native ?? [];
  return pts.some((v, i) => i % 2 === 1 && v === 1);
}

/** Whether the letters of `q` appear in `s` in order, close together. */
function subsequence(q: string, s: string): boolean {
  let i = 0;
  let gaps = 0;
  for (let j = 0; j < s.length && i < q.length; j++) {
    if (s[j] === q[i]) {
      i++;
    } else if (i > 0) {
      gaps++;
    }
  }
  return i === q.length && gaps <= q.length;
}

/** How well one query word matches a driver; 0 for not at all. */
export function tokenScore(token: string, fs: Field[]): number {
  let best = 0;
  // "rtl8125" finds "8125": a part number's digits without its prefix.
  const digits = /^[a-z]+(\d{4,}[a-z]*)$/.exec(token)?.[1];
  for (const f of fs) {
    let s = 0;
    if (f.text === token) {
      s = 10;
    } else if (f.text.startsWith(token)) {
      s = 7;
    } else if (f.text.includes(token)) {
      s = token.length >= 3 ? 5 : 0;
    } else if (digits && f.text.includes(digits)) {
      s = 3;
    } else if (token.length >= 4 && f.weight >= 4 &&
               subsequence(token, f.text)) {
      s = 1;
    }
    best = Math.max(best, s * f.weight);
  }
  return best;
}

/**
 * The drivers that match `query`, best first.
 *
 * Every word must match something: a driver's name, a device it
 * covers, its Kconfig prompt or description, or its vendor directory.
 * An exact name scores above a prefix, a prefix above a substring.
 */
export function search(data: XdpData, query: string,
                       limit = 20): XdpDriver[] {
  const tokens = query.split(/[\s,/]+/).map(squash).filter(Boolean);
  if (!tokens.length) {
    return [];
  }
  const scored: [number, XdpDriver][] = [];
  for (const d of data.drivers) {
    const fs = fields(d);
    let total = 0;
    let ok = true;
    for (const t of tokens) {
      const s = tokenScore(t, fs);
      if (!s) {
        ok = false;
        break;
      }
      total += s;
    }
    if (ok) {
      scored.push([total, d]);
    }
  }
  // Ties go to a driver with XDP, then to the shorter name: "virtio"
  // means virtio_net before virtio_can.
  scored.sort((a, b) => b[0] - a[0] ||
    Number(everNative(b[1])) - Number(everNative(a[1])) ||
    a[1].id.length - b[1].id.length ||
    a[1].id.localeCompare(b[1].id));
  return scored.slice(0, limit).map(([, d]) => d);
}
