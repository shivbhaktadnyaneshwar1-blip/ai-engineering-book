# Hostinger deploy

**Astro 7 needs Node ≥ 22.12.** Use **Node 24** (or 22) in hPanel — not Node 20.

This repo’s `.npmrc` forces **`registry.npmjs.org`** so Hostinger never tries Avalara Artifactory (your laptop’s global `~/.npmrc` must not leak into `package-lock.json`).

| Setting | Value |
| --- | --- |
| **Node.js** | **24** |
| **Framework** | Astro |
| **Build command** | `npm run build` |
| **Output** | `dist` |
| **Mode** | static / publish |
| **`ASTRO_BASE_PATH`** | do **not** set (only for GitHub Pages) |

## If `npm install` fails with `Exit handler never called!`

Try **Node 24** first (newer npm). If it still fails and hPanel allows a custom build step:

```bash
npm install -g npm@latest && npm install && npm run build
```

Or build locally (`npm run build`) and upload `dist/` only.

## GitHub Pages

See `scripts/github-pages-deploy.yml` — builds with Node 22+ on GitHub runners.