import React from 'react';
import Layout from '@theme/Layout';
import Link from '@docusaurus/Link';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import ReleaseCode, {useRelease} from '@site/src/components/ReleaseCode';
import {apt} from '@site/src/components/snippets';
import Bars from '@site/src/components/Bars';
import {
  Button, Figure, FwlCode, Label, More, Panel, Terminal,
} from '@site/src/components/Brand';
import PacketField from '@site/src/components/PacketField';
import Screenshot from '@site/src/components/Screenshot';
import {SceneTabs} from '@site/src/components/PacketScene';
import {SCENES} from '@site/src/components/packets/scenes';

// /firewall/: f on a Linux box. The FWL examples are f's
// fwl/examples, read at build time (fwlExamples() in
// docusaurus.config.ts); the numbers are docs/performance.md's; the
// console's screenshots are f's docs/img/console, copied into
// static/img/console/.

const PERF = '/benchmarks/performance/';
const BLOCKLIST = `${PERF}#through-a-10000-entry-blocklist`;

interface Example {
  title: string;
  text: string;
  file: string;
}

const EXAMPLES: Example[] = [
  {title: 'A threat feed is one lookup, however long.',
   text: '50,000 prefixes cost the same as 1,000.',
   file: 'blocklist_table.fw'},
  {title: 'Ban a SYN flood\'s sources, not just its packets.',
   text: 'More than 50 new connections a second, or one touch of a trap '
     + 'port, and a source is out for an hour.',
   file: 'trap_ban.fw'},
];

export default function Firewall(): React.ReactElement {
  const release = useRelease();
  const {siteConfig} = useDocusaurusContext();
  const fwl = siteConfig.customFields?.fwlExamples as Record<string, string>;
  const examples =
    `https://github.com/einheitdev/f/tree/v${release}/fwl/examples`;
  return (
    <Layout
      title="eBPF firewall and router for Linux, run from a browser"
      description={'einheit f on a Linux server or router: a web console, '
        + 'changes that are taken back unless confirmed, updates with the '
        + 'way back, backups and history in git, and a policy written in '
        + 'FWL.'}>
      <main className="e-page">
        <header className="e-hero">
          <div className="e-wrap e-hero__grid">
            <div>
              <Label>Firewall and router</Label>
              <h1 className="e-hero__title e-hero__title--product">
                The whole firewall is one short program.
              </h1>
              <p className="e-hero__lead">
                A gateway for an office or a home lab, on a small board or
                a Debian server, run from a browser: zones, NAT, port
                forwards, DHCP and DNS. The policy is built in the
                console&apos;s forms or written in FWL, in one file you can
                read, version and test.
              </p>
              <div className="e-actions">
                <Button to="/docs/host-firewall/">
                  Host firewall in ten minutes
                </Button>
                <Button to="/docs/first-hour/" kind="secondary">
                  First hour (appliance)
                </Button>
              </div>
            </div>
            <PacketField shape="wall" className="e-hero__field" />
          </div>
        </header>

        <section className="e-section">
          <div className="e-wrap">
            <Label index="01">The console</Label>
            <h2 className="e-h2">Run it from a browser.</h2>
            <p className="e-prose">
              The console is on the box&apos;s LAN address over HTTPS, with
              a certificate the box makes. It has no default account: the
              first one is made with a one-time code the box shows on its
              own screen. Every page shows what the datapath is doing, a
              year of history is kept on disk, and an operator can change
              everything the console shows.
            </p>
            <Screenshot name="overview" wide
                        alt={'The einheit f console on an office gateway: '
                          + 'the datapath, the policy, traffic and drops '
                          + 'by rule'}>
              The overview of an office gateway: the datapath armed on every
              port, the policy in sync, traffic, and drops by rule.
            </Screenshot>
            <div className="e-shots">
              <Screenshot name="rule-builder"
                          alt={'Adding a rule to a zone in the console\'s '
                            + 'form, with the FWL it writes beside it'}>
                A rule built in a form, with the FWL it writes shown as you
                type. The editor beside it is FWL itself.
              </Screenshot>
              <Screenshot name="terminal-drawer"
                          alt={'The console\'s terminal drawer, running '
                            + 'einheit-f under the Zones page'}>
                The CLI, <code>einheit-f</code>, in a drawer on every page,
                as you and with your role.
              </Screenshot>
            </div>
            <div style={{marginTop: '2.5rem'}}>
              <More to="/docs/dashboard/">The console</More>
            </div>
          </div>
        </section>

        <section className="e-section">
          <div className="e-wrap e-split">
            <div>
              <Label index="02">Changed safely</Label>
              <h2 className="e-h2">Every change can be taken back.</h2>
              <p className="e-lead">
                In the console or the CLI, a change is checked and its
                packet tests are run before it is applied. Then it waits to
                be confirmed: if nobody does in time, the box puts the old
                configuration back by itself.
              </p>
              <More to="/docs/howto/change-something-safely/">
                Changing something safely
              </More>
            </div>
            <Screenshot name="change-confirm-window"
                        alt={'A live policy change in the console, with '
                          + 'its countdown, Confirm, Revert now and Extend'}>
              A change is live with a countdown: confirm it, revert it now,
              or let the window run out.
            </Screenshot>
          </div>
        </section>

        <section className="e-section">
          <div className="e-wrap e-split">
            <div>
              <Label index="03">Updates</Label>
              <h2 className="e-h2">It updates itself, with the way back.</h2>
              <p className="e-lead">
                From einheit&apos;s signed APT repository at{' '}
                <code>https://einheit.dev/repo</code>, on the stable or the
                testing channel. An update backs the box up, installs,
                checks the box and waits to be confirmed. A failed check or
                an expired window brings back the old version and its
                configuration.
              </p>
              <p className="e-prose">
                From the console it is Settings, Updates. f&apos;s packages
                are held, so <code>apt upgrade</code> leaves them alone.
                A host firewall or a Kubernetes node is upgraded by apt
                from the same repository.
              </p>
              <More to="/docs/install/#updating">Updating</More>
            </div>
            <Panel title="the box" tag="einheit-f">
              <Terminal lines={[
                '$ sudo einheit-f update check',
                '$ sudo einheit-f update apply',
                '$ sudo einheit-f update confirm      # keep it',
                '$ sudo einheit-f update rollback     # or go back now',
              ]} />
            </Panel>
          </div>
        </section>

        <section className="e-section">
          <div className="e-wrap e-split">
            <div>
              <Label index="04">Backups and history</Label>
              <h2 className="e-h2">
                Backups, and the configuration&apos;s history in git.
              </h2>
              <p className="e-lead">
                The box backs itself up daily, weekly or after every
                confirmed change, and keeps the last N or the last N days.
                Its history is a git repository: one commit per confirmed
                change, with its author, pushed to your git server over
                SSH if you like.
              </p>
              <p className="e-prose">
                A backup or a commit goes back into the candidate, and is
                applied like any change, with its window. The console
                downloads a backup and puts one back.
              </p>
              <div className="e-mores">
                <More to="/docs/install/#backups">Backups</More>
                <More to="/docs/howto/keep-the-configuration-in-git/">
                  History in git
                </More>
              </div>
            </div>
            <Panel title="the box" tag="einheit-f">
              <Terminal lines={[
                '$ sudo einheit-f set backup schedule change',
                '$ sudo einheit-f set backup keep last 14 days 90',
                '$ sudo einheit-f show backups',
                '$ sudo einheit-f set history remote '
                  + 'git@git.example.lan:ops/fw.git',
                '$ sudo einheit-f show history',
              ]} />
            </Panel>
          </div>
        </section>

        <section className="e-section">
          <div className="e-wrap e-split">
            <div>
              <Label index="05">Learned in the kernel</Label>
              <h2 className="e-h2">Ban anyone who knocks on telnet.</h2>
              <p className="e-lead">
                Everywhere, for an hour. Learned in the kernel at line rate:
                no log parser, no fail2ban.
              </p>
              <More to="/docs/fwl/">The FWL guide</More>
            </div>
            <Panel title="tripwire.fw" tag="FWL">
              <FwlCode source={fwl['tripwire.fw']} wrap />
            </Panel>
          </div>
        </section>

        <section className="e-section">
          <div className="e-wrap">
            <Label index="06">How it reads</Label>
            <h2 className="e-h2">A few lines of FWL, acted out.</h2>
            <SceneTabs
              scenes={[SCENES.tested, SCENES.blocklist, SCENES.gateway,
                       SCENES.ban]}
              label="FWL examples" />
          </div>
        </section>

        <section className="e-section">
          <div className="e-wrap">
            <Label index="07">FWL</Label>
            <h2 className="e-h2">
              A threat feed and a flood, in a few lines each.
            </h2>
            <div className="e-grid e-grid--2">
              {EXAMPLES.map((e) => (
                <div key={e.file} className="e-point">
                  <h3>{e.title}</h3>
                  <p>{e.text}</p>
                  <Panel title={e.file} tag="FWL">
                    <FwlCode source={fwl[e.file]} wrap />
                  </Panel>
                </div>
              ))}
            </div>
            <p className="e-prose" style={{marginTop: '2rem'}}>
              These are f&apos;s own{' '}
              <Link to={examples}>examples</Link>, as the release ships
              them. The <Link to="/docs/fwl/">FWL guide</Link> is ten steps
              from <code>allow</code> and <code>drop</code> to zones, NAT,
              rate limits and testing a policy before the box runs it. The
              same language runs in a{' '}
              <Link to="/kubernetes/">FirewallPolicy on Kubernetes</Link>.
              A changed policy is swapped in without dropping a packet or
              a connection.
            </p>
            <Screenshot name="drops-live" wide
                        alt={'The console\'s Drops page: drop events live, '
                          + 'each with the rule that decided it'}>
              Every drop, live, with the line of the policy that decided
              it, most of them here from sources a learned ban put in{' '}
              <code>banned</code>.
            </Screenshot>
          </div>
        </section>

        <section className="e-section">
          <div className="e-wrap e-split">
            <div>
              <Label index="08">Tested before it runs</Label>
              <h2 className="e-h2">
                Test a policy on a laptop, before the box loads it.
              </h2>
              <p className="e-lead">
                A policy comes with packet tests: this packet, on this hook,
                is dropped; this one is allowed. <code>fwl test</code> runs
                them on a laptop or in CI, with the compiler alone as a
                Python wheel, before the box ever loads the policy.
              </p>
              <More to="/docs/fwl/10-testing/">Testing a policy</More>
            </div>
            <Panel title="your laptop or CI" tag="fwl">
              <Terminal lines={[
                `$ pip install fwl-${release}-py3-none-any.whl`,
                '$ fwl test --source rules.fw tests/',
              ]} />
            </Panel>
          </div>
        </section>

        <section className="e-section">
          <div className="e-wrap">
            <Label index="09">Measured</Label>
            <h2 className="e-h2">10 GbE on a small ARM board.</h2>
            <p className="e-prose">
              An Orange Pi 5 Plus (RK3588) with a ConnectX 10 GbE card,
              against RFC 2544: the highest offered rate at which nothing is
              lost, at 0.01% loss. The policy is real L3 forwarding, with a
              FIB lookup, a MAC rewrite and a TTL decrement per packet.
            </p>
            <div className="e-table-wrap" style={{margin: '2rem 0 3rem'}}>
              <table className="e-table">
                <thead>
                  <tr>
                    <th>workload</th><th>64 B</th><th>IMIX</th>
                    <th>1518 B</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td><strong>drop</strong>: storm shield, blocklists</td>
                    <td>6,433,444 pps</td>
                    <td>3,240,759 pps (<strong>99.0% of line</strong>)</td>
                    <td>line-limited</td>
                  </tr>
                  <tr>
                    <td><strong>forward</strong>: one direction</td>
                    <td>3,865,457 pps</td>
                    <td>3,230,294 pps (<strong>98.7% of line</strong>)</td>
                    <td>9.73 Gb/s (98.5%)</td>
                  </tr>
                  <tr>
                    <td>
                      <strong>bidirectional</strong>: both directions,
                      aggregate
                    </td>
                    <td>3,513,116 pps</td>
                    <td><strong>10.83 Gb/s</strong></td>
                    <td><strong>19.39 Gb/s (98.2% of line)</strong></td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="e-figures">
              <Figure value="411 ns" source={{to: PERF,
                                             label: 'Performance'}}>
                per packet for the compiled FWL program, under 5% of the
                machine while it forwards
              </Figure>
              <Figure value="227" source={{to: BLOCKLIST,
                                           label: 'Blocklist'}}>
                instructions, whether the blocklist holds 1,000 prefixes or
                50,000: the size is in a map, not in the code
              </Figure>
              <Figure value="165 ms" source={{to: PERF,
                                              label: 'Performance'}}>
                ssh round trip under a 3 Mpps flood, against 214 ms idle:
                the box stays reachable while every port is hammered
              </Figure>
            </div>
            <div className="e-teaser">
              <div className="e-teaser__text">
                <h3>Through a 10,000-entry blocklist</h3>
                <p>
                  Both directions at IMIX, against Netgate's published
                  pfSense Plus figures for 10,000 ACLs, measured the same
                  way.
                </p>
                <p className="e-muted">
                  The forms are not identical: Netgate's are 10,000
                  independent rules, this is one rule against a 10,000-entry
                  prefix table. f has no IPsec, and an appliance buys a
                  case, redundant power and support that a dev board does
                  not. <Link to={BLOCKLIST}>Read the caveats</Link>.
                </p>
              </div>
              <Bars unit="Gb/s" rows={[
                {label: 'f, 10k prefixes', note: '~200 EUR board',
                 value: 10.70, ours: true},
                {label: 'Netgate 8200 MAX, 10k ACLs', note: '$1,749',
                 value: 5.10},
                {label: 'Netgate 6100, 10k ACLs', note: '$899',
                 value: 2.73},
              ]} />
            </div>
          </div>
        </section>

        <section className="e-section">
          <div className="e-wrap">
            <Label index="10">Where it runs</Label>
            <h2 className="e-h2">A server, a router, or a container.</h2>
            <div className="e-cells">
              <div className="e-cell">
                <h3>A server that keeps its own network</h3>
                <p>
                  f filters the ports and leaves addresses, routes and names
                  to whatever configured them: cloud-init, netplan,
                  NetworkManager, ifupdown.
                </p>
                <More to="/docs/host-firewall/">
                  Host firewall in ten minutes
                </More>
              </div>
              <div className="e-cell">
                <h3>A box with two ports that routes</h3>
                <p>
                  From a board on a bench to a network that gets addresses
                  and reaches the internet, with f owning the box's network.
                </p>
                <More to="/docs/first-hour/">First hour (appliance)</More>
              </div>
              <div className="e-cell">
                <h3>In a container</h3>
                <p>
                  The images for amd64 and arm64, on ghcr.io with a Docker
                  Hub mirror.
                </p>
                <More to="/docs/container/">f in a container</More>
              </div>
            </div>
            <p className="e-prose" style={{marginTop: '2rem'}}>
              Before you run it in front of anything: the{' '}
              <Link to="/docs/concepts/">concepts</Link>, and{' '}
              <Link to="/docs/recovery/">recovery</Link> for when a policy
              locks you out. Whether your network card runs f at full
              speed: the <Link to="/xdp-drivers/">XDP driver finder</Link>.
            </p>
          </div>
        </section>

        <section className="e-section">
          <div className="e-wrap e-split">
            <div>
              <Label index="11">Install</Label>
              <h2 className="e-h2">Debian 13, release {release}.</h2>
              <p className="e-lead">
                From einheit&apos;s APT repository, for amd64. The install
                page has the release&apos;s packages checked against{' '}
                <code>SHA256SUMS</code>, the containers and building from
                source.
              </p>
              <More to="/install/#debian-13-the-firewall">
                Install the firewall
              </More>
            </div>
            <div className="e-install">
              <ReleaseCode>{apt}</ReleaseCode>
            </div>
          </div>
        </section>

        <section className="e-cta">
          <div className="e-wrap e-cta__inner">
            <div>
              <h2>Your own policy, loaded in ten minutes.</h2>
              <p>
                A Debian 13 server, filtering its own ports with a policy
                you wrote, checked from another machine.
              </p>
              <div className="e-actions">
                <Button to="/docs/host-firewall/">Start</Button>
                <Button to="/docs/fwl/" kind="secondary">Learn FWL</Button>
              </div>
            </div>
            <PacketField shape="wall" className="e-cta__field"
                         inkVar="--e-cta-text" paperVar="--e-cta-bg"
                         seed={29} />
          </div>
        </section>
      </main>
    </Layout>
  );
}
