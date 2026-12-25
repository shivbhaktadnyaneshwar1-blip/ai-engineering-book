# Cloudflare Pages (static book — no Wrangler Worker)

Your log shows **`npm run build` succeeded**, then failed on:

```text
Executing user deploy command: npx wrangler deploy
```

That command is for **Cloudflare Workers**, not a static Starlight site. Wrangler then runs `astro add cloudflare`, changes the config, and the **second** build breaks (`satteri-wasm32-wasi`).

This repo is **static only** (`output: "static"`, folder `dist/`). No Worker, no KV, no `wrangler deploy`.

## Fix in Cloudflare dashboard

**Workers & Pages → your project → Settings → Builds & deployments**

| Field | Value |
| --- | --- |
| **Build command** | `npm run build` |
| **Build output directory** | `dist` |
| **Deploy command** | **leave empty / delete** — do **not** use `npx wrangler deploy` |

Save and **Retry deployment**.

Use **Pages** connected to GitHub, not a standalone Worker named `ai-engineering-book`.

## If Wrangler modified your repo on the server

If a failed deploy committed Cloudflare adapter files, revert on `main`:

- Remove `@astrojs/cloudflare` from `package.json` / `astro.config.mjs`
- Remove `wrangler.toml` if it appeared
- Keep `astro.config.mjs` as in GitHub (Starlight only, no `adapter`)

## GitHub Pages (alternative)

No Wrangler — add `.github/workflows/deploy.yml` from `scripts/github-pages-deploy.yml` on GitHub.