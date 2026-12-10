import React from 'react';
import Layout from '@theme/Layout';
import Link from '@docusaurus/Link';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import InstallTabs from '@site/src/components/InstallTabs';
import {useRelease} from '@site/src/components/ReleaseCode';
import {
  Arrow, Button, Figure, Label, More, Panel, PolicyCode, Terminal,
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
            <Label>Open-source firewall and Kubernetes CNI</Label>
            <h1 className="e-hero__title">
              Firewall rules you can read.
            </h1>
            <p className="e-hero__lead">
              f is a firewall for Linux servers and routers, and the
              network of a Kubernetes cluster. In both you say what traffic
              may pass in FWL, a small language in which blocking a threat
              feed or banning a flood takes a few lines.
            </p>
            <div className="e-actions">
              <Button to="/docs/quickstart-kind/">Try it on kind</Button>
              <Button to="/docs/host-firewall/" kind="secondary">
                Set up a firewall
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
            <h2>Firewall</h2>
            <p>
              On a server, or as the router in front of a network. A
              200 EUR board forwards 10 GbE in both directions.
            </p>
            <More to="/firewall/">The firewall</More>
          </div>
          <div>
            <PacketField shape="layers" />
            <h2>Policy</h2>
            <p>
              Written in FWL: short rules you can read, a whole threat
              feed in one table, and bans the firewall learns on its own.
            </p>
            <More to="/docs/fwl/">The FWL guide</More>
          </div>
          <div>
            <PacketField shape="cluster" />
            <h2>Cluster</h2>
            <p>
              Pod networking, Services and NetworkPolicy in one piece, in
              place of your CNI and kube-proxy. It tells you which policy
              drops a packet.
            </p>
            <More to="/kubernetes/">The Kubernetes CNI</More>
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
        <h2 className="e-h2">A few lines of FWL, and what they do.</h2>
        <SceneTabs scenes={SCENE_ORDER} label="FWL examples" />
      </div>
    </section>
  );
}

function Tested(): React.ReactElement {
  const {siteConfig} = useDocusaurusContext();
  const policy = siteConfig.customFields?.heroPolicy as string;
  return (
    <section className="e-section">
      <div className="e-wrap e-split">
        <div>
          <Label index="03">On Kubernetes</Label>
          <h2 className="e-h2">A policy ships with its own tests.</h2>
          <p className="e-lead">
            From the <Link to="/docs/quickstart-kind/">quickstart</Link>:
            a ban, for a minute, on any source that opens more than four
            connections a second to the web pods. The tests ship with the
            policy, every node runs them before it enforces it, and a
            version that fails never reaches a packet.{' '}
            <code>kubectl f policy test</code> runs the same check in CI.
          </p>
          <More to="/docs/quickstart-kind/">Quickstart on kind</More>
        </div>
        <Panel title="web-guard.yaml" tag="FirewallPolicy · FWL"
               className="e-policy">
          <PolicyCode source={policy} />
          <Terminal lines={[
            '$ kubectl f policy test web-guard.yaml',
            'PASS  FirewallPolicy web-guard',
            '  pass  four connections in a second ban the source',
          ]} />
        </Panel>
      </div>
    </section>
  );
}

function Products(): React.ReactElement {
  return (
    <section className="e-section">
      <div className="e-wrap">
        <Label index="02">Firewall and Kubernetes CNI</Label>
        <h2 className="e-h2">
          One policy language, in two places.
        </h2>
        <div className="e-grid e-grid--2">
          <article className="e-card">
            <p className="e-card__kicker">Kubernetes CNI</p>
            <h3>Your cluster's network, in one piece.</h3>
            <p>
              Pod networking, NetworkPolicy and Services of every type,
              kube-proxy optional, masquerade, IPv4 and IPv6, and WireGuard
              between nodes. On kind, GKE and EKS.
            </p>
            <ul className="e-ticks">
              <li>FirewallPolicy: FWL with its own packet tests</li>
              <li>FQDNPolicy: egress to DNS names, with no proxy</li>
              <li>
                <Link to="/docs/loadbalancer/">LoadBalancer addresses</Link>
                {' '}with no MetalLB, and a firewall in front of your{' '}
                <Link to="/docs/ingress/">ingress controller</Link>
              </li>
              <li>
                <code>kubectl f explain</code>: which policy drops a packet,
                before it is sent
              </li>
            </ul>
            <div className="e-card__links">
              <More to="/kubernetes/">The Kubernetes CNI</More>
              <More to="/docs/quickstart-kind/">Quickstart on kind</More>
            </div>
          </article>
          <article className="e-card">
            <p className="e-card__kicker">Firewall</p>
            <h3>A firewall you program, not configure.</h3>
            <p>
              On a small board or a Debian server, for the host itself or
              as the router in front of a network. One FWL file holds the
              filtering, the NAT, the rate limits and the bans.
            </p>
            <ul className="e-ticks">
              <li>Bans and rate limits learned in the kernel</li>
              <li>A threat feed is one lookup, however long</li>
              <li>
                <code>fwl test</code> runs the policy's tests before the box
                does
              </li>
              <li>A new policy goes in without dropping a connection</li>
            </ul>
            <div className="e-card__links">
              <More to="/firewall/">The firewall</More>
              <More to="/docs/host-firewall/">
                Host firewall in ten minutes
              </More>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}

function Why(): React.ReactElement {
  return (
    <section className="e-section">
      <div className="e-wrap e-split">
        <div>
          <Label index="04">Explain</Label>
          <h2 className="e-h2">
            Ask which policy drops a packet, before it is sent.
          </h2>
          <p className="e-lead">
            <code>kubectl f explain</code> and <code>kubectl f
            simulate</code> say what would happen to a packet and which
            policy decides, including with policies you have not applied
            yet.
          </p>
          <More to="/docs/explain/">Explain</More>
        </div>
        <Panel title="no packet sent">
          <Terminal lines={[
            '$ kubectl f explain --from pod demo/client \\',
            '    --to svc demo/web:80/tcp',
            'DROPPED by NetworkPolicy demo/web-from-frontend '
              + '(ingress of demo/web): ...',
          ]} />
        </Panel>
      </div>
    </section>
  );
}

function Measured(): React.ReactElement {
  return (
    <section className="e-section">
      <div className="e-wrap">
        <Label index="05">Measured</Label>
        <h2 className="e-h2">Numbers with their method attached.</h2>
        <p className="e-lead">
          Every number on this site comes from a run written up with its
          method and its caveats, and the write-ups say where f loses,
          too.
        </p>
        <div className="e-figures">
          <Figure value="10.83 Gb/s" source={{
            to: '/benchmarks/performance/', label: 'Performance'}}>
            through a 200 EUR board, both directions at IMIX: the range
            of appliances that cost three to eight times as much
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
          <Label index="06">Install</Label>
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
        <Label index="07">From the blog</Label>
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
          <h2>Try it on kind in five minutes.</h2>
          <p>
            A two-node cluster whose only network is f, then a
            NetworkPolicy, egress to a DNS name, and a ban written in FWL.
          </p>
          <div className="e-actions">
            <Button to="/docs/quickstart-kind/">Start the quickstart</Button>
            <Button to="/install/" kind="secondary">Install</Button>
          </div>
        </div>
        <PacketField shape="layers" className="e-cta__field"
                     inkVar="--e-cta-text" paperVar="--e-cta-bg"
                     seed={31} />
      </div>
    </section>
  );
}

export default function Home(): React.ReactElement {
  return (
    <Layout
      title="Firewall rules you can read"
      description={'einheit f is an open-source firewall for Linux '
        + 'servers and routers, and a CNI for Kubernetes. Its rules are '
        + 'written in FWL, a small language, and tested before they run. '
        + 'MIT licensed.'}>
      <main className="e-page">
        <Hero />
        <HowItReads />
        <Products />
        <Tested />
        <Why />
        <Measured />
        <Install />
        <Blog />
        <Closing />
      </main>
    </Layout>
  );
}
