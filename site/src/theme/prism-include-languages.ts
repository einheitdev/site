// The languages the docs' code blocks are highlighted in beyond the
// theme's own: Prism's components named in the config, as theme-classic
// loads them, and two of the site's: `fwl` and `console` (a terminal
// session), whose grammars are in src/components/tokens.ts.

import siteConfig from '@generated/docusaurus.config';
import type * as PrismNamespace from 'prismjs';
import {consoleGrammar, fwlGrammar} from '@site/src/components/tokens';

export default function prismIncludeLanguages(
    PrismObject: typeof PrismNamespace): void {
  const {themeConfig: {prism}} = siteConfig;
  const {additionalLanguages} = prism as {additionalLanguages: string[]};
  // Prism's components add themselves to the Prism on the window, and
  // prism-react-renderer has its own: it is put there while they load.
  const scope = globalThis as {Prism?: typeof PrismNamespace};
  const before = scope.Prism;
  scope.Prism = PrismObject;
  additionalLanguages.forEach((lang) => {
    // eslint-disable-next-line global-require, import/no-dynamic-require
    require(`prismjs/components/prism-${lang}`);
  });
  delete scope.Prism;
  if (typeof before !== 'undefined') {
    scope.Prism = PrismObject;
  }
  PrismObject.languages.fwl = fwlGrammar();
  PrismObject.languages.console =
    consoleGrammar() as PrismNamespace.Grammar;
}
