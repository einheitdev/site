# einheit.dev

The website for [f](https://github.com/einheitdev/f), served at https://einheit.dev by GitHub Pages from this repository: a home page, a page for each product (the Kubernetes CNI and the firewall), the documentation, the install page, the benchmarks, a blog and the changelog. [Docusaurus](https://docusaurus.io/) 3.9, in einheit's identity.

## The look

Paper and ink: one red accent, IBM Plex Sans and Plex Mono, square corners, ink rules, light and dark following the visitor's system setting (with a toggle).

- [src/css/custom.css](src/css/custom.css): the palette, the fonts and Docusaurus's own pages (navbar, docs, blog, tables, code, admonitions). Its header says which colours were adjusted for contrast.
- [src/css/pages.css](src/css/pages.css) and [src/components/Brand.tsx](src/components/Brand.tsx): the home and product pages' sections, buttons, ink code panels and figures.
- [src/theme/Footer/](src/theme/Footer/index.tsx): the footer. The navbar is `themeConfig.navbar` in [docusaurus.config.ts](docusaurus.config.ts), with its two Prism themes.
- Room: sections are far apart and separated by whitespace or one hairline, not boxes; headlines are Plex Sans 500 with tight tracking, in sentence case; prose stops at about 62 to 66 characters. The docs keep their density, with a little more air.
- Packet fields ([src/components/PacketField.tsx](src/components/PacketField.tsx), drawing code in [src/components/packets/](src/components/packets/)): small worlds drawn as a pen would draw them, under a view that sways slowly about the corner, on a 2D canvas with no library. Structures are chamfered boxes ([solid.ts](src/components/packets/solid.ts)): every edge of a box is cut, and it is drawn as a wireframe, its outline heavy, the edges inside it fine and the hidden ones faint, over a wash of the paper so what is behind it still shows through. Its faces are shaded by hatching, lit from above and the left: the top clear, the faces across z hatched once, the faces across x cross-hatched, the chamfers clear because they catch the light; a top may be ruled into tiles instead. The hatching is on the surface, about 5.5 CSS px apart, so it turns with the view, and a solid fades towards the paper with depth. The same marks serve both themes: light lines on ink in the dark one. A packet is one filled square, ink on its way in, teal (`--e-pass`) once a gate has let it through and red when dropped, never smaller than about 6 CSS px. A frame strokes five paths a solid and fills a square a packet. Four shapes: `hero` (sources, a gate, hosts), `wall` (the firewall, one solid with its battlements), `layers` (a policy: four plain plates ruled into tiles, not chamfered) and `cluster` (Kubernetes: four node cubes and dashed links). They draw only while on screen and the tab is visible, are a still with reduced motion, take their colours from the CSS variables (`inkVar` and `paperVar` for an inverted section), and carry fewer packets on small screens.
- Scenes ([src/components/PacketScene.tsx](src/components/PacketScene.tsx), data in [src/components/packets/scenes.ts](src/components/packets/scenes.ts)): a player for a snippet of FWL. It sits open on the page, with no frame or panel: a head with the file, its language, a hairline timeline of the loop with a small tick at each decision (red for a drop) and the transport as quiet borderless icon buttons (restart, play or pause, step to the next packet's decision). The code is on the paper with subtle line numbers and the colours of [src/components/tokens.ts](src/components/tokens.ts) (ink, the red and three earths, sepia, olive and ochre, with no blue; deepened for the light paper in the scene block of `pages.css`); the deciding line is lit with a band, red for a drop, with the verdict as a small word at its end. The stage beside it is an isometric view straight on the page with a faint dotted floor: places as the same chamfered, hatched wireframe boxes (a host a cube, a table a slab ruled into a tray with its entries as squares, and an open square for each packet it counts, set with `counts` on the packet), the gate a tall slab, a place not in play paler, routes dashed, packets squares, teal on the way out of the gate when allowed. Under the code, a plain status line has the verdict word in its colour, the note and the loop's tally, small and muted. A scene is data: its lines, which lines make each rule, its places and a timeline of packets with the rules that decide them. A packet with `queued` leaves early and waits in a queue in front of the gate, `GAP` behind the one ahead of it, and goes in only once that one is clear, so no two packets ever share the gate; a dropped packet falls clear of it, an answer leaves only once the request has arrived, and only the head of a queue is tagged. The lines must be copied from the file the scene names; `npm test` checks that, that every timeline agrees with its verdicts, that no two packets in view overlap, and the ticks, stepping and tally. With reduced motion every scene is a still with its deciding line lit, and stepping shows the next still. Several scenes share a row of text tabs, the chosen one over a red rule, a two-column grid under 600 px (`SceneTabs`, roving tabindex, arrow keys, Home and End).
- `npm run demo -- <out.html>` writes one self-contained page with every field and scene, light and dark, from the same code (and the player's rules from `pages.css`, between its `scene` and `tokens` markers), for review without building the site; `<out.html>#bench` times each one.
- Code in the docs and the blog is highlighted by Prism in the colours of the code panels, light and dark (`codeStyles()` in [docusaurus.config.ts](docusaurus.config.ts)): keywords and keys sepia, strings, numbers and constants ochre, variables and packet fields olive, calls in ink, red only for a drop or a failure and green only for an allow or a pass. Two languages are the site's own, registered in [src/theme/prism-include-languages.ts](src/theme/prism-include-languages.ts) from the grammars in [src/components/tokens.ts](src/components/tokens.ts): `fwl`, which reads a policy exactly as the panels' `fwlTokens()` does (`npm test` holds the two together over every policy in the FWL guide), and `console`, a terminal session, with each command apart from its output. f's docs write a session as a block with no language, or `text`; [tools/site_docs.py](../tools/site_docs.py) marks the ones that hold a `$ ` prompt as `console`.
- The benchmark charts are drawn by f's [docs/img/make_charts.py](https://github.com/einheitdev/f/blob/master/docs/img/make_charts.py) in einheit's house style for plots (f's [docs/img/README.md](https://github.com/einheitdev/f/blob/master/docs/img/README.md)), twice: `<name>.png` on paper and `<name>-dark.png` on ink, with f always in the red, each named competitor in its own colour, and a second run of a series hatched in that series' colour. Markdown shows them as GitHub does, `![alt](img/<name>.png#gh-light-mode-only)` followed by `![alt](img/<name>-dark.png#gh-dark-mode-only)`: GitHub picks by the reader's theme, and on the site a rule in `custom.css` hides the other one. The `Chart` component ([src/components/Chart.tsx](src/components/Chart.tsx)) takes both as `src` and `dark`. A release from before the dark drawings has only the light one, which `tools/site_docs.py` then copies as the dark one too. A chart in `charts/<tag>/` stands in for that release's chart of the same name, wherever it is served: f took up the house style after 0.16.0, so `charts/v0.16.0/` holds 0.16.0's charts drawn again by f's master (commit `543c0a74`) from the same numbers. A directory for another tag than the release built from is not used, and `tools/site_docs.py` says so: delete it once f's next release is out. The blog shows them from `/img/f/`, where the build serves f's `docs/img`.
- The fonts are self-hosted in [static/fonts/](static/fonts/) with their licence: the site makes no request to a font service. The logo, icon and favicons in `static/img/` are generated by [brand/logo.py](../brand/README.md); change them there.

The Kubernetes page's FirewallPolicy is read from f's [docs/quickstart-kind.md](https://github.com/einheitdev/f/blob/master/docs/quickstart-kind.md) (`web-guard.yaml`) and its latest post from `blog/`, both by `docusaurus.config.ts`, so neither is copied. The firewall page's FWL examples are read the same way from f's [fwl/examples](https://github.com/einheitdev/f/tree/master/fwl/examples) (`fwlExamples()`, without each file's heading comment), and the scenes' learned ban is `fwl/examples/trap_ban.fw`. Its console screenshots are f's `docs/img/console/`, copied into [static/img/console/](static/img/console/) as `<name>.png` and `<name>-dark.png` and shown by the `Screenshot` component ([src/components/Screenshot.tsx](src/components/Screenshot.tsx)) in the visitor's theme: a new screenshot is dropped in under the same name. Every number on the home and product pages is quoted from f's `docs/performance.md`, `docs/conformance.md` or README: change it there first. The scenes' FWL is copied from the f files they name, which `npm test` checks against the release.

## Where the pages come from

| on the site | from |
|---|---|
| `/`, `/kubernetes/`, `/firewall/` | [src/pages/](src/pages/) (`index.tsx`, `kubernetes.tsx`, `firewall.tsx`), React |
| `/install/` | [src/pages/install.mdx](src/pages/install.mdx) |
| `/xdp-drivers/` | [src/pages/xdp-drivers.tsx](src/pages/xdp-drivers.tsx), with [static/data/xdp-drivers.json](static/data/xdp-drivers.json) generated from the Linux source ([below](#the-xdp-driver-finder)) |
| `/docs/` | f's [docs/](https://github.com/einheitdev/f/blob/master/docs/README.md) at its latest release, generated, never edited here |
| `/docs/changelog/` | f's [CHANGELOG.md](https://github.com/einheitdev/f/blob/master/CHANGELOG.md) at its latest release, generated |
| `/benchmarks/` | [benchmarks/index.mdx](benchmarks/index.mdx), a summary that quotes the two pages below |
| `/benchmarks/performance/`, `/benchmarks/conformance/` | f's [docs/performance.md](https://github.com/einheitdev/f/blob/master/docs/performance.md) and [docs/conformance.md](https://github.com/einheitdev/f/blob/master/docs/conformance.md), generated |
| `/blog/` | [blog/](blog/) |
| `/repo/` | the APT repository, built by the workflow from every f release's `.deb` |
| `/version.json` | the f release the site was built from (`{"f": "v0.15.1", "commit": ...}`), generated |

## Which f

The site documents f's **latest release**, not its `master`: the docs, the changelog, the install commands' version, the charts and the scenes' sources all come from one checkout of [einheitdev/f](https://github.com/einheitdev/f) at that release's tag. [tools/f_release.py](../tools/f_release.py) finds it (GitHub's `releases/latest`, or the highest `vX.Y.Z` tag when the API cannot be reached) and clones it into `.f/` at the repository's root, which git ignores. Set `F_DIR` to use another checkout instead, such as your own f with unreleased docs (absolute, or relative to `site/`), and `F_REF` to name the ref its GitHub links should use (default: the release tag the checkout is at, else `master`).

f's `docs/` is the only copy of the documentation. [tools/site_docs.py](../tools/site_docs.py) copies it into `.generated/` (ignored by git) before every `npm start` and `npm run build` (`npm run sync`), and rewrites the links that only work on GitHub: a link to another published page stays a page link, an image goes beside the page, and a link to anything else in f (source, manifests, `perf-data/`) goes to `github.com/einheitdev/f/blob/<tag>/`, the release the page is from. "Edit this page" opens the file on f's `master`, where it is changed. It also writes `.generated/static/`: `version.json` and f's `docs/img` as `/img/f/`.

Not on the site, by `EXCLUDE` in `tools/site_docs.py`: `docs/design/` (historical design notes), `docs/RELEASE_v*.md` (the changelog links to them on GitHub), and `docs/F_DEVELOPMENT_METHODOLOGY.md` and `docs/releasing.md` (about working on f, not using it). Links to them go to GitHub.

The install commands' version is the first dated section of the release's `CHANGELOG.md`, read by [docusaurus.config.ts](docusaurus.config.ts).

The sidebar is [sidebars.ts](sidebars.ts). A new page in `docs/` is built and published without it, but reachable only by links until it is added there.

## Preview

Node 20 and Python 3:

```
cd site
npm ci
npm start              # http://localhost:3000, drafts shown
npm run build          # what the workflow builds; fails on a broken link
npm run serve          # serve build/ at http://localhost:3000
npm test               # the packet fields and scenes (after a sync)
F_DIR=~/dev/f npm start   # with a local checkout of f instead
```

`npm start` and `npm run build` fetch f's latest release first, unless `F_DIR` is set; offline they use the one already in `.f/`. `npm start` reloads on changes under `site/`, but not on changes in f's `docs/`: run `npm run sync` (or restart) after editing a page there.

The build fails on a broken link or anchor (`onBrokenLinks` and `onBrokenAnchors` are `throw`, broken markdown links too). f's `python3 ci/check_links.py` checks the same links as GitHub resolves them; both should pass.

The Python tools' tests, from the repository's root: `python3 -m pytest -q tools/tests` (with `F_DIR` or `.f/`, they also hold [tools/mdlinks.py](../tools/mdlinks.py) to f's own link checks).

`docs/` is read as CommonMark (`markdown.format: 'detect'`), so `<` and `{` in it are text. The site's own `.mdx` pages are MDX.

## The blog

A post with `draft: true` in its front matter shows under `npm start` and is left out of `npm run build`, so it is not published. While no post is published there is no `/blog/` and the navbar does not link it. The launch post is drafted outside this repo until it is reviewed; it goes in as `blog/<date>-<slug>/index.mdx`. Each post has a card, its title beside one of the site's fields (the post's `card:` front matter names it: `hero`, `wall`, `layers` or `cluster`), seeded by its slug, made by [brand/cards.py](../brand/README.md#social-cards): its front matter names the light one as `image:` (the post's `og:image`; the site's default is `static/img/og-default.png`), and the post opens with `<PostCard slug="<slug>" />` ([src/components/PostCard.tsx](src/components/PostCard.tsx)), which shows both drawings, the reader's theme its own, from file names that change with the drawing so a redrawn card is not held back by a cache (decorative, so an empty `alt`), which the blog's list shows too. The list has its own `h1` (`src/theme/BlogListPage/`); the blog's description is its meta description only and is not shown. Run it after adding a post or changing a title.

## The XDP driver finder

`/xdp-drivers/` answers "will f run fast on my network card?": a visitor types a card, chip or driver and picks a kernel or a distribution, and each matching driver shows its native XDP, XDP_REDIRECT, redirect target (`ndo_xdp_xmit`), AF_XDP zero-copy and multi-buffer support, since which release, its declared `xdp_features`, and a verdict for f. The page is [src/pages/xdp-drivers.tsx](src/pages/xdp-drivers.tsx), its search, verdicts and distributions [src/components/xdp/finder.ts](src/components/xdp/finder.ts) (a distribution's kernel is in `DISTROS`; update it when one moves), and `npm test` holds them to the data (`scripts/xdp.test.mjs`).

The data, [static/data/xdp-drivers.json](static/data/xdp-drivers.json), is read from the Linux source of every release from 4.8 to the newest by [tools/xdp_drivers.py](../tools/xdp_drivers.py), never typed. Regenerate it after a kernel release, from the repository's root:

```
python3 tools/xdp_drivers.py
```

It keeps a partial clone of the stable tree in `~/.cache/einheit-xdp-finder/linux` (blobless, each release fetched shallow and checked out sparsely: `drivers/net` and a few headers: about 370 MB for every release from 4.8 to 7.3, against several GB for a full clone) and each release's result in `~/.cache/einheit-xdp-finder/results/`, so a re-run fetches and reads only the new releases. The first run took about 40 minutes, mostly fetching; reading every release again from the clone (after a change to the analysis, which bumps `ANALYSIS_VERSION`) about 8. `--last v7.3` stops at a release, `--tree DIR --driver igc` reads one checkout and prints it, and `XDP_FINDER_CACHE` moves the cache. How each capability is read, and the hand-written names vendors sell parts by (`ALIASES`), are in the tool's docstrings; `python3 -m pytest -q tools/tests/test_xdp_drivers.py` tests it on small fixture trees and spot-checks the committed data against known facts (mlx5, i40e, ixgbe, virtio_net, r8169, igc, veth, bnxt, ice, ena, stmmac).

## How it deploys

[.github/workflows/pages.yml](../.github/workflows/pages.yml): on a push to `main`, by hand (workflow_dispatch), when f publishes a release (f's `release.yml` sends a `repository_dispatch` of type `f-release` with its `SITE_DISPATCH_TOKEN` secret), and every six hours, when it rebuilds only if f's latest release is not the one the live `https://einheit.dev/version.json` names.

1. `tools/f_release.py latest` names f's latest release; f is checked out at that tag into `.f/`.
2. `npm ci` and `npm run build` in `site/`, with `F_DIR` and `F_REF` set to that checkout and tag.
3. [tools/apt_repo.py](../tools/apt_repo.py) downloads every f release's `.deb` (`gh release download --repo einheitdev/f`) into `site/build/repo/pool/main`, and writes two suites over it, `stable` (the releases) and `testing` (the releases and the pre-releases, a GitHub release marked as one): a Packages index per architecture (amd64 today), each package's record with a `Changes` field (its version's section of the CHANGELOG the package ships, which an appliance's `update check` shows), and a Release file (Origin `einheit`, Label `f`, component `main`) signed as `Release.gpg` and `InRelease` with this repository's `APT_GPG_KEY` secret as `ci@einheit.dev`. Until the secret and `static/repo/key.gpg` both exist it leaves the repository out with a warning and the site still deploys. A public key that is not the secret's fails the deploy.
4. `site/build` is uploaded and deployed to Pages, with the custom domain `einheit.dev` (`static/CNAME`), behind Cloudflare.

[.github/workflows/ci.yml](../.github/workflows/ci.yml) runs the tests, flake8, the typecheck and a full build on every push and pull request.

## The APT repository

When wanted:

1. Make a signing key for the repository alone, uid `ci@einheit.dev`, no passphrase (the workflow cannot type one), for example `gpg --batch --passphrase '' --quick-gen-key 'einheit f APT repository <ci@einheit.dev>' ed25519 sign 3y` with `GNUPGHOME` set to a new, empty directory.
2. Commit its public half as `site/static/repo/key.gpg` (`gpg --armor --export ci@einheit.dev`); the site serves it at `https://einheit.dev/repo/key.gpg`. Commit the same file to f as `deploy/apt/einheit-archive-keyring.asc`: the package carries it, and an appliance's APT source is pinned to it (f's `docs/install.md` § Updating). It is armored: a box names it with `Signed-By:` under an `.asc` name.
3. Add the secret half as this repository's secret `APT_GPG_KEY` (`gpg --armor --export-secret-keys ci@einheit.dev`), Settings → Secrets and variables → Actions. Keep a backup offline: losing it means every user re-imports a new key.
4. Run the workflow and check `https://einheit.dev/repo/dists/stable/InRelease`, then the commands on `/install/` on a clean Debian 13.
5. Done for 0.17.0: the repository is live and [src/pages/install.mdx](src/pages/install.mdx) installs from it.
