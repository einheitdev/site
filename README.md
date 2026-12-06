# einheit.dev

The website of einheit and [f](https://github.com/einheitdev/f), the eBPF firewall and Kubernetes CNI: https://einheit.dev.

| directory | what |
|---|---|
| [site/](site/README.md) | the website, Docusaurus: its pages, blog, look, and how it builds and deploys |
| [brand/](brand/README.md) | einheit's logo, wordmark, icon, favicons and social cards, and the scripts that draw them |
| [tools/](tools/) | the build's Python: [f_release.py](tools/f_release.py) (which f release, and a checkout of it), [site_docs.py](tools/site_docs.py) (f's docs/ made into the site's), [apt_repo.py](tools/apt_repo.py) (the APT repository at /repo), and their tests |
| [.github/workflows/](.github/workflows/) | `pages.yml` deploys, `ci.yml` tests |

The site documents f's latest release: every build fetches einheitdev/f at that release's tag and generates the docs, the changelog and the install commands from it, and `/version.json` names it. A new release of f rebuilds the site by itself. [site/README.md](site/README.md#which-f) has how, and how to build against a local checkout of f instead.

```
cd site && npm ci && npm start          # http://localhost:3000
python3 -m pytest -q tools/tests        # from the root
```

This repository was split out of einheitdev/f, with its history. Changes to the documentation itself are made in f's `docs/`.
