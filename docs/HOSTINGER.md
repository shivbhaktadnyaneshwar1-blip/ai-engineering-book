# Hostinger deploy (GitHub → Astro static site)

Your log showed **Node.js 22** and `npm install` dying with **`Exit handler never called!`**. That is a [known npm + Node 22 bug](https://github.com/npm/cli/issues/8974) on some Linux builders — not your book content.

## Fix in hPanel (required)

Open the Node.js / GitHub deployment app for this site:

| Setting | Value |
| --- | --- |
| **Node.js version** | **20** (LTS) — **not 22** |
| **Application type** | Astro |
| **Build command** | `npm run build` |
| **Output directory** | `dist` |
| **Package manager** | npm |
| **Mode** | static / publish (empty entry file) |

Repo pins Node 20 via `engines` in `package.json`, `.nvmrc`, and `.node-version`.

Redeploy after switching to Node 20.

## Environment variables

| Host | Set |
| --- | --- |
| **GitHub Pages** | `ASTRO_BASE_PATH=github-pages` (in Actions workflow only) |
| **Hostinger** (custom domain or `*.hostingersite.com`) | Leave **unset** — site builds with `base: /` |

Do not copy the GitHub Pages base path to Hostinger unless the site lives in a subfolder.

## If install still fails on Hostinger

1. **Build on GitHub, upload `dist/` only** — enable GitHub Actions workflow, download artifact, or use GitHub Pages for free hosting (already configured in `scripts/github-pages-deploy.yml`).
2. **Locally:** `npm run build` then upload the `dist/` folder via Hostinger File Manager (static hosting, no server build).
3. **Memory:** In hPanel, if you can set env vars, try `NODE_OPTIONS=--max-old-space-size=2048` for the build step.

## Why GitHub Pages is simpler

Build runs on GitHub runners (Node 22 in workflow works there). Hostinger shared builders are stricter — Node 20 avoids the npm crash.