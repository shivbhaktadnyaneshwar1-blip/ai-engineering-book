# Cloudflare (static book)

Your log often shows **`npm run build` succeeded**, then failure on **`npx wrangler deploy`** with `satteri-wasm32-wasi`. That is **Workers Builds**, not classic **Pages**.

## Why `deploy command: true` does not help

| Deploy command | What happens |
| --- | --- |
| `npx wrangler deploy` (default) | If **`wrangler.toml` is missing** on the branch CI builds, Wrangler **auto-config** runs `astro add cloudflare` → **second** build → `satteri` error. |
| `true` | Deploy step does **nothing** — **`dist/` is never uploaded**. You may still **Retry** an old failed deployment and see the **same timestamp** / old log. |

**Fix for Workers Builds:** keep deploy as **`npx wrangler deploy`** and commit **`wrangler.toml`** in this repo (static assets only, no adapter).

## Workers Builds (Git → Worker `ai-engineering-book`)

**Workers & Pages → project → Settings → Build**

| Field | Value |
| --- | --- |
| **Build command** | `npm run build` |
| **Deploy command** | `node scripts/wrangler-deploy.mjs` (uploads OAuth Build secrets to the Worker; plain `npx wrangler deploy` leaves `/auth/debug` false) |
| **Root directory** | `/` |

Push `wrangler.toml` from this repo, then run a **new** deployment (new commit or **Create deployment**). Do not only **Retry** the old `19:06:08` run.

Do **not** set `ASTRO_BASE_PATH` on a custom `workers.dev` / your domain (site uses `base: '/'`).

## Custom domain (`learnaiwithdanny.in`)

1. **Workers & Pages** → `ai-engineering-book` → **Custom domains** → add `learnaiwithdanny.in` (and `www` if you use it).
2. DNS for the zone must be on Cloudflare.
3. `worker/index.js` **301-redirects** any `*.workers.dev` request to `https://learnaiwithdanny.in` (path + query preserved). **`run_worker_first = true`** in `wrangler.toml` is required — otherwise Cloudflare serves `dist/` without running the Worker.
4. Canonical URLs come from `site.config.json` `siteUrl` / `PUBLIC_SITE_URL`.
4. Set **Production** env `PUBLIC_SITE_URL` = `https://learnaiwithdanny.in` on Workers Builds.

## Classic Cloudflare Pages (alternative)

**Create → Pages → Connect Git** (type must be **Pages**, not Workers import).

| Field | Value |
| --- | --- |
| **Build command** | `npm run build` |
| **Build output directory** | `dist` |
| **Deploy command** | **empty** (Pages has no Wrangler deploy step) |

## If Wrangler modified your repo on the server

If a failed deploy committed Cloudflare adapter files, revert on `main`:

- Remove `@astrojs/cloudflare` from `package.json` / `astro.config.mjs`
- Remove `wrangler.toml` if it appeared
- Keep `astro.config.mjs` as in GitHub (Starlight only, no `adapter`)

## GitHub Pages (alternative)

No Wrangler — add `.github/workflows/deploy.yml` from `scripts/github-pages-deploy.yml` on GitHub.