import React from 'react';
import Layout from '@theme/Layout';
import Link from '@docusaurus/Link';
import {Button, Label, More} from '@site/src/components/Brand';

// /about/: who makes einheit f. Facts from f's GOVERNANCE.md.

const GITHUB = 'https://github.com/einheitdev/f';
const KARL = 'https://github.com/KRuskowski';

export default function About(): React.ReactElement {
  return (
    <Layout
      title="About"
      description={'einheit f is designed and built by Karl Ruskowski, '
        + 'its author and maintainer.'}>
      <main className="e-page">
        <header className="e-hero">
          <div className="e-wrap">
            <Label>About</Label>
            <h1 className="e-hero__title e-hero__title--product">
              einheit f is made by Karl Ruskowski.
            </h1>
            <p className="e-hero__lead">
              I design and build f, write its documentation and cut its
              releases. einheit is the name my work is published under.
            </p>
            <div className="e-actions">
              <Button to={KARL}>Karl on GitHub</Button>
              <Button to={GITHUB} kind="secondary">f on GitHub</Button>
            </div>
          </div>
        </header>

        <section className="e-section">
          <div className="e-wrap e-split">
            <div>
              <Label index="01">One maintainer</Label>
              <h2 className="e-h2">Led by its author, in the open.</h2>
              <p className="e-lead">
                f has one maintainer, and that is a real limit: reviews,
                releases and answers move at one person's pace. The tests,
                the upstream conformance suites and the release checks
                carry part of that. Decisions are made in issues, and the
                reasons are written down.
              </p>
              <More to={`${GITHUB}/blob/master/GOVERNANCE.md`}>
                Governance
              </More>
            </div>
            <div>
              <Label index="02">Get in touch</Label>
              <h2 className="e-h2">Issues first.</h2>
              <p className="e-lead">
                Questions, bugs and proposals are{' '}
                <Link to={`${GITHUB}/issues`}>issues on GitHub</Link>.
                Security problems are reported privately, as{' '}
                <Link to={`${GITHUB}/blob/master/SECURITY.md`}>
                  SECURITY.md
                </Link>{' '}
                describes.
              </p>
              <More to={`${GITHUB}/blob/master/CONTRIBUTING.md`}>
                Contributing
              </More>
            </div>
          </div>
        </section>
      </main>
    </Layout>
  );
}
