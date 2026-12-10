import React from 'react';
import Head from '@docusaurus/Head';
import Layout from '@theme/Layout';
import Link from '@docusaurus/Link';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import InstallTabs from '@site/src/components/InstallTabs';
import {useRelease} from '@site/src/components/ReleaseCode';
import {
  Arrow, Button, Figure, Label, More, Panel, Terminal,
} from '@site/src/components/Brand';
import Bars from '@site/src/components/Bars';
import PacketField from '@site/src/components/PacketField';
import {SceneTabs} from '@site/src/components/PacketScene';
import {SCENE_ORDER} from '@site/src/components/packets/scenes';

const CAVEATS =
  '/benchmarks/performance/#through-a-10000-entry-blocklist';

// Every number on this page is quoted from docs/performance.md,
// docs/conformance.md or the README. Change it there first.

interface Post {
  title: string;
  permalink: string;
  date: string;
  excerpt: string;
}

function Hero(): React.ReactElement {
  const release = useRelease();
  return (
    <header className="e-hero">
      <div className="e-wrap">
        <div className="e-hero__grid">
          <div className="e-hero__text">
            <Label>Open-source eBPF firewall and Kubernetes CNI</Label>
            <h1 className="e-hero__title">
              A firewall you program, not configure.
            </h1>
            <p className="e-hero__lead">
              einheit f is a firewall for Linux servers and routers, and a
              Kubernetes CNI with the same firewall built in. Its policy is
              a short program that can count, remember and ban, in a few
              lines you can read.
            </p>
            <div className="e-actions">
              <Button to="/docs/quickstart-kind/">
                Kubernetes quickstart
              </Button>
              <Button to="/docs/host-firewall/" kind="secondary">
                Firewall quickstart
              </Button>
            </div>
            <p className="e-hero__meta">
              <Link to="/docs/changelog/">Release {release}</Link>
              <span>MIT licensed</span>
              <Link to="https://github.com/einheitdev/f">
                Source on GitHub
              </Link>
            </p>
          </div>
          <PacketField shape="hero" />
        </div>
        <div className="e-trio">
          <div>
            <PacketField shape="wall" />
            <h2>On a server or a router</h2>
            <p>
              Filtering, NAT, rate limits and bans in one file, for a
              Debian server or the box in front of a network.
            </p>
            <More to="/firewall/">The firewall</More>
          </div>
          <div>
            <PacketField shape="cluster" />
            <h2>In a Kubernetes cluster</h2>
            <p>
              Pod networking, NetworkPolicy and Services in place of your
              CNI and kube-proxy, with{' '}
              <Link to="/docs/loadbalancer/">LoadBalancer addresses</Link>
              {' '}and a firewall before your{' '}
              <Link to="/docs/ingress/">ingress</Link> on bare metal.
            </p>
            <More to="/kubernetes/">The Kubernetes CNI</More>
          </div>
          <div>
            <PacketField shape="layers" />
            <h2>One language for both</h2>
            <p>
              FWL reads top to bottom. A table holds a whole threat feed,
              and a rule can remember a source and refuse it from then on.
            </p>
            <More to="/docs/fwl/">The FWL guide</More>
          </div>
        </div>
      </div>
    </header>
  );
}

function HowItReads(): React.ReactElement {
  return (
    <section className="e-section">
      <div className="e-wrap">
        <Label index="01">How it reads</Label>
        <h2 className="e-h2">Read a policy. Watch it decide.</h2>
        <SceneTabs scenes={SCENE_ORDER} label="FWL examples" />
      </div>
    </section>
  );
}

function BeforeItRuns(): React.ReactElement {
  return (
    <section className="e-section">
      <div className="e-wrap">
        <Label index="02">Before it runs</Label>
        <h2 className="e-h2">Know what a policy does before it runs.</h2>
        <div className="e-grid e-grid--2">
          <div className="e-point">
            <h3>Tests travel with the policy</h3>
            <p>
              A policy carries packet tests: this packet is dropped, that
              one allowed. They run on a laptop or in CI, every node runs
              them again before it enforces a new version, and a version
              that fails never reaches a packet.
            </p>
            <Panel title="a limit of 5 instead of 3">
              <Terminal lines={[
                "$ sed 's/rate_limit(3/rate_limit(5/' web-guard.yaml \\",
                '    | kubectl f policy test -',
                'FAIL  FirewallPolicy web-guard',
                '  refused: FirewallPolicy web-guard: 1 of 1 of its '
                  + 'tests fail; ...',
              ]} />
            </Panel>
            <More to="/docs/fwl/10-testing/">Testing a policy</More>
          </div>
          <div className="e-point">
            <h3>Explain says which policy decides</h3>
            <p>
              <code>kubectl f explain</code> says what would happen to a
              packet and which policy decides, before the packet is sent.
              {' '}<code>kubectl f simulate</code> asks the same of
              policies you have not applied yet.
            </p>
            <Panel title="no packet sent">
              <Terminal lines={[
                '$ kubectl f explain --from pod demo/client \\',
                '    --to svc demo/web:80/tcp',
                'DROPPED by NetworkPolicy demo/web-from-frontend',
                '  (ingress of demo/web): ...',
              ]} />
            </Panel>
            <More to="/docs/explain/">Explain</More>
          </div>
        </div>
      </div>
    </section>
  );
}

function Measured(): React.ReactElement {
  return (
    <section className="e-section">
      <div className="e-wrap">
        <Label index="03">Measured</Label>
        <h2 className="e-h2">Numbers with their method attached.</h2>
        <p className="e-lead" style={{marginBottom: '3rem'}}>
          Every number on this site comes from a run written up with its
          method and its caveats, and the write-ups say where f loses,
          too.
        </p>
        <div className="e-figures">
          <Figure value="10.83 Gb/s" source={{
            to: '/benchmarks/performance/', label: 'Performance'}}>
            forwarded in both directions at IMIX, measured against
            RFC 2544 on a small ARM board
          </Figure>
          <Figure value="34.5-37.3%" source={{
            to: '/benchmarks/performance/#f-0150-against-upstream-cilium',
            label: 'Against Cilium'}}>
            of upstream Cilium 1.20.5's memory on GKE with the same history,
            f 0.15.0 (61.6% with WireGuard)
          </Figure>
          <Figure value="46 / 47 / 22" source={{
            to: '/benchmarks/conformance/', label: 'Conformance'}}>
            upstream NetworkPolicy, Services and DualStack specs passed,
            none failed, on kind with 0.16.0
          </Figure>
        </div>
        <div className="e-teaser">
          <div className="e-teaser__text">
            <h3>Through a 10,000-entry blocklist</h3>
            <p>
              Bidirectional L3 forwarding at IMIX, against Netgate's
              published pfSense Plus figures for 10,000 ACLs, measured the
              same way. A blocklist written as one table lookup costs the
              same at 1,000 prefixes as at 50,000.
            </p>
            <p className="e-muted">
              The forms are not identical, and an appliance buys a case,
              redundant power and support that a dev board does not.{' '}
              <Link to={CAVEATS}>
                Read the caveats
              </Link>.
            </p>
            <More to="/benchmarks/">All benchmarks</More>
          </div>
          <Bars unit="Gb/s" rows={[
            {label: 'f, 10k prefixes', note: '~200 EUR board',
             value: 10.70, ours: true},
            {label: 'Netgate 8200 MAX, 10k ACLs', note: '$1,749',
             value: 5.10},
            {label: 'Netgate 6100, 10k ACLs', note: '$899', value: 2.73},
          ]} />
        </div>
      </div>
    </section>
  );
}

function Install(): React.ReactElement {
  const release = useRelease();
  return (
    <section className="e-section">
      <div className="e-wrap e-split">
        <div>
          <Label index="04">Install</Label>
          <h2 className="e-h2">One line for each.</h2>
          <p className="e-lead">
            The latest release is {release}. The install page has every
            way, with what each needs: Helm without kube-proxy, the APT
            repository, the container images and building from source.
          </p>
          <More to="/install/">Every way to install</More>
        </div>
        <div className="e-install">
          <InstallTabs />
        </div>
      </div>
    </section>
  );
}

function Blog(): React.ReactElement | null {
  const {siteConfig} = useDocusaurusContext();
  const post = siteConfig.customFields?.latestPost as Post | null;
  if (!post) {
    return null;
  }
  return (
    <section className="e-section">
      <div className="e-wrap">
        <Label index="05">From the blog</Label>
        <Link to={post.permalink} className="e-post">
          <time dateTime={post.date}>{post.date}</time>
          <h3>{post.title}</h3>
          <p>{post.excerpt}</p>
          <span className="e-more">Read the post<Arrow /></span>
        </Link>
      </div>
    </section>
  );
}

function Closing(): React.ReactElement {
  return (
    <section className="e-cta">
      <div className="e-wrap e-cta__inner">
        <div>
          <h2>Five minutes on kind, ten on a server.</h2>
          <p>
            A two-node cluster whose only network is f, or a Debian server
            filtering its own ports with a policy you wrote.
          </p>
          <div className="e-actions">
            <Button to="/docs/quickstart-kind/">
              Kubernetes quickstart
            </Button>
            <Button to="/docs/host-firewall/" kind="secondary">
              Firewall quickstart
            </Button>
          </div>
        </div>
        <PacketField shape="layers" className="e-cta__field"
                     inkVar="--e-cta-text" paperVar="--e-cta-bg"
                     seed={31} />
      </div>
    </section>
  );
}

// What f is, for search engines (schema.org), beside the page's own
// title and description.
function structured(release: string): string {
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    'name': 'einheit f',
    'alternateName': 'f',
    'applicationCategory': 'SecurityApplication',
    'applicationSubCategory': 'Firewall, Kubernetes CNI',
    'operatingSystem': 'Linux',
    'description': 'An open-source eBPF firewall for Linux servers and '
      + 'routers, and a Kubernetes CNI with the same firewall built in. '
      + 'Its policy is a short program in FWL.',
    'url': 'https://einheit.dev/',
    'softwareVersion': release,
    'license': 'https://opensource.org/licenses/MIT',
    'isAccessibleForFree': true,
    'offers': {'@type': 'Offer', 'price': '0', 'priceCurrency': 'USD'},
    'sameAs': ['https://github.com/einheitdev/f'],
    'author': {'@type': 'Person', 'name': 'Karl Ruskowski',
               'url': 'https://einheit.dev/about/'},
  });
}

export default function Home(): React.ReactElement {
  const release = useRelease();
  return (
    <Layout
      title="A firewall you program, not configure"
      description={'einheit f is an open-source eBPF firewall for Linux '
        + 'servers and routers, and a Kubernetes CNI with the same '
        + 'firewall built in. Its policy is a short program you can read '
        + 'and test. MIT licensed.'}>
      <Head>
        <script type="application/ld+json">{structured(release)}</script>
      </Head>
      <main className="e-page">
        <Hero />
        <HowItReads />
        <BeforeItRuns />
        <Measured />
        <Install />
        <Blog />
        <Closing />
      </main>
    </Layout>
  );
}
