import fs from 'node:fs';
import path from 'node:path';
import type {Config} from '@docusaurus/types';
import type * as Preset from '@docusaurus/preset-classic';

// The checkout of f the site is built from: F_DIR (absolute, or
// relative to site/), else the latest release that ../tools/site_docs.py
// fetched into ../.f before the build (npm's prestart and prebuild).
const F_ROOT = process.env.F_DIR
  ? path.resolve(process.env.F_DIR)
  : path.join(__dirname, '..', '.f');

// The release, from the first dated section of the checkout's
// CHANGELOG.md ("## [0.15.0] - 2026-12-05"): at a release tag, that
// release. So the install commands follow the release without an edit
// here.
function latestRelease(): string {
  const changelog = fs.readFileSync(
    path.join(F_ROOT, 'CHANGELOG.md'), 'utf8');
  const m = changelog.match(/^## \[(\d+\.\d+\.\d+)\] - \d{4}-\d{2}-\d{2}/m);
  if (!m) {
    throw new Error('CHANGELOG.md has no released version');
  }
  return m[1];
}

// Whether the blog has a post the production build publishes. A post
// with `draft: true` is left out of `npm run build` (and shown by
// `npm start`); with none left there is no /blog/, and the navbar does
// not link it.
function blogHasPosts(): boolean {
  if (process.env.NODE_ENV !== 'production') {
    return true;
  }
  const blog = path.join(__dirname, 'blog');
  const posts = fs.readdirSync(blog, {recursive: true, encoding: 'utf8'})
    .filter((f) => /\.mdx?$/.test(f));
  return posts.some((f) => {
    const text = fs.readFileSync(path.join(blog, f), 'utf8');
    const front = text.match(/^---\n([\s\S]*?)\n---/);
    return !(front && /^draft:\s*true\s*$/m.test(front[1]));
  });
}

// The FirewallPolicy of f's docs/quickstart-kind.md (web-guard.yaml),
// shown verbatim on the home page, so it stays the one the quickstart
// runs.
function heroPolicy(): string {
  const page = fs.readFileSync(
    path.join(F_ROOT, 'docs', 'quickstart-kind.md'), 'utf8');
  const m = page.match(/cat > web-guard\.yaml <<'EOF'\n([\s\S]*?)\nEOF\n/);
  if (!m) {
    throw new Error('docs/quickstart-kind.md has no web-guard.yaml');
  }
  return m[1];
}

// The policies of f's fwl/examples/ that /firewall/ shows, by file
// name, each without the comment that heads the file: the page quotes
// the examples as the release ships them.
const FIREWALL_EXAMPLES = ['tripwire.fw', 'trap_ban.fw',
                           'blocklist_table.fw'];

function fwlExamples(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of FIREWALL_EXAMPLES) {
    const text = fs.readFileSync(
      path.join(F_ROOT, 'fwl', 'examples', name), 'utf8');
    const lines = text.split('\n');
    let i = 0;
    while (i < lines.length && /^(#.*)?$/.test(lines[i])) {
      i += 1;
    }
    if (i === lines.length) {
      throw new Error(`fwl/examples/${name} has no policy`);
    }
    out[name] = lines.slice(i).join('\n').trimEnd();
  }
  return out;
}

interface Post {
  title: string;
  permalink: string;
  date: string;
  excerpt: string;
}

// Markdown inline syntax taken out of a paragraph, for the home page's
// excerpt of a post: links keep their text, code its content.
function plain(text: string): string {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[`*_]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// The colours a code theme is made of.
interface CodeColors {
  sepia: string;
  ochre: string;
  olive: string;
  red: string;
  green: string;
  ink: string;
  quiet: string;
  muted: string;
}

// A Prism theme's styles in `c`: one set of rules for both themes.
function codeStyles(c: CodeColors) {
  return [
    {types: ['keyword', 'builtin', 'important', 'atrule', 'tag',
             'attr-name', 'property', 'key'],
     style: {color: c.sepia}},
    {types: ['string', 'char', 'template-string', 'attr-value', 'regex',
             'number', 'boolean', 'constant'],
     style: {color: c.ochre}},
    {types: ['variable'],
     style: {color: c.olive}},
    {types: ['function', 'class-name', 'fwl-action', 'fwl-hook'],
     style: {color: c.ink, fontWeight: '600' as const}},
    {types: ['fwl-drop', 'fail'],
     style: {color: c.red, fontWeight: '600' as const}},
    {types: ['fwl-allow', 'pass'],
     style: {color: c.green, fontWeight: '600' as const}},
    {types: ['command'],
     style: {color: c.ink, fontWeight: '500' as const}},
    {types: ['prompt'],
     style: {color: c.muted, fontWeight: '400' as const}},
    {types: ['comment', 'block-comment', 'prolog', 'doctype', 'cdata'],
     style: {color: c.muted, fontStyle: 'italic' as const}},
    {types: ['operator', 'punctuation'],
     style: {color: c.quiet}},
  ];
}

// The newest post the production build publishes, or null: its title,
// URL, date (from the directory, YYYY-MM-DD-slug) and its description,
// or its first paragraph when it has none.
function latestPost(): Post | null {
  const blog = path.join(__dirname, 'blog');
  const posts = fs.readdirSync(blog, {recursive: true, encoding: 'utf8'})
    .filter((f) => /\.mdx?$/.test(f))
    .sort()
    .reverse();
  for (const f of posts) {
    const text = fs.readFileSync(path.join(blog, f), 'utf8');
    const m = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
    const front = m ? m[1] : '';
    if (process.env.NODE_ENV === 'production' &&
        /^draft:\s*true\s*$/m.test(front)) {
      continue;
    }
    const dated = f.match(/(\d{4})-(\d{2})-(\d{2})-([^/]+?)(?:\/|\.mdx?$)/);
    if (!dated) {
      continue;
    }
    const field = (k: string) => {
      const v = front.match(new RegExp(`^${k}:\\s*(.*)$`, 'm'));
      return v ? v[1].trim().replace(/^"(.*)"$/, '$1') : '';
    };
    const slug = field('slug') ||
      `${dated[1]}/${dated[2]}/${dated[3]}/${dated[4]}`;
    const body = (m ? m[2] : text).split(/\n\s*\n/)
      .map((p) => p.trim())
      .find((p) => p && !/^(import |\{\/\*|#|!\[|<)/.test(p)) || '';
    return {
      title: field('title'),
      permalink: `/blog/${slug}/`,
      date: `${dated[1]}-${dated[2]}-${dated[3]}`,
      excerpt: field('description') || plain(body),
    };
  }
  return null;
}

const GITHUB = 'https://github.com/einheitdev/f';

const config: Config = {
  title: 'einheit f',
  tagline: 'A firewall you program, not configure',
  favicon: 'img/favicon.ico',

  url: 'https://einheit.dev',
  baseUrl: '/',
  trailingSlash: true,

  organizationName: 'einheitdev',
  projectName: 'f',

  onBrokenLinks: 'throw',
  onBrokenAnchors: 'throw',

  // .generated/static has /version.json (the f release built from) and
  // /img/f/ (f's docs/img, for the blog), by ../tools/site_docs.py.
  staticDirectories: ['static', '.generated/static'],

  customFields: {
    release: latestRelease(),
    heroPolicy: heroPolicy(),
    fwlExamples: fwlExamples(),
    latestPost: latestPost(),
  },

  // docs/ is CommonMark written for GitHub, not MDX: `<` and `{` are
  // text there. .md is read as CommonMark; .mdx (the site's own pages)
  // as MDX.
  markdown: {
    format: 'detect',
    hooks: {
      onBrokenMarkdownLinks: 'throw',
    },
  },

  i18n: {
    defaultLocale: 'en',
    locales: ['en'],
  },

  // No stylesheet or font from another host: the fonts are
  // static/fonts, named in src/css/custom.css, so no request leaves
  // einheit.dev for them.
  headTags: [
    {tagName: 'link', attributes: {
      rel: 'icon', type: 'image/png', sizes: '32x32',
      href: '/img/favicon-32.png'}},
    {tagName: 'link', attributes: {
      rel: 'icon', type: 'image/png', sizes: '16x16',
      href: '/img/favicon-16.png'}},
    {tagName: 'link', attributes: {
      rel: 'apple-touch-icon', sizes: '180x180',
      href: '/img/apple-touch-icon.png'}},
    {tagName: 'link', attributes: {
      rel: 'manifest', href: '/site.webmanifest'}},
  ],

  plugins: [
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'benchmarks',
        // Generated by ../tools/site_docs.py from f's docs/performance.md,
        // docs/conformance.md and site/benchmarks/.
        path: '.generated/benchmarks',
        routeBasePath: 'benchmarks',
        sidebarPath: './sidebarsBenchmarks.ts',
        numberPrefixParser: false,
      },
    ],
  ],

  // Search runs in the browser over an index built with the site: no
  // request leaves einheit.dev for it.
  themes: [
    [
      '@easyops-cn/docusaurus-search-local',
      {
        hashed: true,
        indexDocs: true,
        indexBlog: true,
        indexPages: true,
        docsRouteBasePath: ['docs', 'benchmarks'],
        docsDir: ['.generated/docs', '.generated/benchmarks'],
        highlightSearchTermsOnTargetPage: false,
        searchResultLimits: 8,
        searchBarShortcutHint: true,
        searchBarPosition: 'right',
      },
    ],
  ],

  presets: [
    [
      'classic',
      {
        docs: {
          // Generated by ../tools/site_docs.py from f's docs/ and
          // CHANGELOG.md; never edited here.
          path: '.generated/docs',
          routeBasePath: 'docs',
          sidebarPath: './sidebars.ts',
          // Keep fwl/01-first-policy as the URL, as in the repository.
          numberPrefixParser: false,
        },
        blog: {
          path: 'blog',
          routeBasePath: 'blog',
          blogTitle: 'Blog',
          // The page's meta description; the list does not show it.
          blogDescription: 'Posts about einheit f, a firewall you program '
            + 'and the Kubernetes CNI built on it.',
          blogSidebarCount: 0,
          showReadingTime: false,
          onUntruncatedBlogPosts: 'ignore',
        },
        theme: {
          customCss: ['./src/css/custom.css', './src/css/pages.css'],
        },
      } satisfies Preset.Options,
    ],
  ],

  themeConfig: {
    colorMode: {
      defaultMode: 'light',
      respectPrefersColorScheme: true,
    },
    // The card links show when shared (brand/cards.py); a post's own is
    // its front matter's image.
    image: 'img/og-default.png',
    navbar: {
      title: '',
      logo: {
        alt: 'einheit f',
        src: 'img/logo-lockup-light.svg',
        srcDark: 'img/logo-lockup-dark.svg',
        width: 116,
        height: 32,
      },
      items: [
        {
          type: 'dropdown',
          label: 'Product',
          position: 'left',
          items: [
            {to: '/kubernetes/', label: 'Kubernetes CNI'},
            {to: '/firewall/', label: 'Firewall'},
            {to: '/xdp-drivers/', label: 'XDP driver finder'},
            {to: '/docs/loadbalancer/', label: 'Load balancing'},
            {to: '/docs/ingress/', label: 'Ingress'},
            {to: '/install/', label: 'Install'},
            {to: '/docs/changelog/', label: 'Changelog'},
          ],
        },
        {
          to: '/docs/',
          label: 'Docs',
          position: 'left',
          activeBaseRegex: '^/docs/(?!changelog/)',
        },
        {
          to: '/benchmarks/',
          label: 'Benchmarks',
          position: 'left',
        },
        ...(blogHasPosts() ? [{
          to: '/blog/',
          label: 'Blog',
          position: 'left' as const,
        }] : []),
        {
          type: 'search',
          position: 'right',
        },
        {
          href: GITHUB,
          label: 'GitHub',
          position: 'right',
          className: 'navbar-github',
        },
        {
          to: '/install/',
          label: 'Get started',
          position: 'right',
          className: 'navbar-cta',
        },
      ],
    },
    // The footer is src/theme/Footer.
    // Code in the docs, in the colours of the site's code panels
    // (src/css/pages.css): keywords and keys sepia, strings, numbers and
    // constants ochre, variables and packet fields olive, calls in ink.
    // Red is for a drop or a failure and green for an allow or a pass,
    // and nothing else: FWL's own tokens (fwl-*) and a terminal
    // session's (prompt, command, pass, fail) come from the grammars in
    // src/components/tokens.ts. Every colour is at least 4.5:1 on its
    // background (#edede8 light, #1a1a19 dark).
    prism: {
      theme: {
        plain: {
          color: '#111111',
          backgroundColor: '#edede8',
        },
        styles: codeStyles({
          sepia: '#6a573f', ochre: '#855100', olive: '#55621a',
          red: '#c0281f', green: '#1c6b43', ink: '#111111',
          quiet: '#3c3c3a', muted: '#5a5a57',
        }),
      },
      darkTheme: {
        plain: {
          color: '#f2f1ec',
          backgroundColor: '#1a1a19',
        },
        styles: codeStyles({
          sepia: '#cdbba1', ochre: '#e3b55f', olive: '#b9c784',
          red: '#ff6b60', green: '#8fd4ae', ink: '#f2f1ec',
          quiet: '#b5b4ae', muted: '#8f8e88',
        }),
      },
      additionalLanguages: ['bash', 'toml', 'ini', 'yaml', 'json'],
    },
  } satisfies Preset.ThemeConfig,
};

export default config;
