# Google AdSense (Auto Ads) on this book site

Set-and-forget ads for human readers — no manual ad slots. The site injects AdSense **only when** a publisher ID is configured.

## workers.dev vs AdSense (important)

Cloudflare Workers URLs look like:

`https://{worker-name}.{account}.workers.dev`

That is **two** labels before `workers.dev` (e.g. `ai-engineering-book.shivbhakta-dnyaneshwar1.workers.dev`). AdSense only treats **one** label on the [Public Suffix List](https://publicsuffix.org/) as a separate “site” (e.g. `something.workers.dev` or `something.pages.dev`). So:

| URL | AdSense “New site” | Book + ads live here? |
| --- | --- | --- |
| `https://shivbhakta-dnyaneshwar1.workers.dev` | Often **accepted** | **No** (not this project’s Worker URL) |
| `https://ai-engineering-book.shivbhakta-dnyaneshwar1.workers.dev` | Usually **rejected** / invalid subdomain | **Yes** (current Workers deploy) |

You cannot fix that mismatch with more tags in `<head>` — you need a URL AdSense accepts **and** that serves this book.

**Practical options (pick one):**

1. **Custom domain** (best) — attach a domain you own to the same Worker or Pages project; add `https://yourdomain.com` in AdSense; set `PUBLIC_SITE_URL` / `site.config.json` `siteUrl`.
2. **Cloudflare Pages** — new **Pages** project from this repo → `https://ai-engineering-book.pages.dev` (one label; commonly addable). See `docs/CLOUDFLARE_PAGES.md` (classic Pages, deploy command empty).
3. **GitHub Pages** — `https://shivbhaktadnyaneshwar1-blip.github.io/ai-engineering-book/` with `ASTRO_BASE_PATH=github-pages` in CI; add that full URL in AdSense.

Keep **only one** canonical URL in `siteUrl` and in AdSense.

## 1. Get approved in AdSense

1. [Google AdSense](https://www.google.com/adsense/) → add your **canonical** live URL (see **workers.dev vs AdSense** below — not every Cloudflare URL is addable).
2. Wait for site approval.
3. In AdSense → **Ads** → **Overview** → turn on **Auto ads** for this site.
4. Copy your **client ID** (`ca-pub-XXXXXXXXXXXXXXXX`).

## 2. Enable the script in this repo

The build adds one tag to every page `<head>` when the client ID is set:

```html
<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-…" crossorigin="anonymous"></script>
```

**Option A — Cloudflare Workers Builds (recommended):**

**Settings → Environment variables** → Production:

| Name | Value |
| --- | --- |
| `PUBLIC_ADSENSE_CLIENT` | `ca-pub-XXXXXXXXXXXXXXXX` |

Redeploy (`git push` or **Create deployment**).

**Option B — `site.config.json`:**

```json
"adsense": {
  "clientId": "ca-pub-XXXXXXXXXXXXXXXX"
}
```

Prefer the env var so the ID is not committed. If both are set, `PUBLIC_ADSENSE_CLIENT` wins.

## 3. Verify

1. In AdSense → **Sites**, the URL must match the live host **exactly** (including subdomain), e.g.  
   `https://ai-engineering-book.shivbhakta-dnyaneshwar1.workers.dev`  
   Not the bare `*.workers.dev` account subdomain and not `http://`.
2. Open the live homepage → **View page source** → confirm `adsbygoogle.js?client=ca-pub-…` and optional  
   `<meta name="google-adsense-account" content="ca-pub-…">`.
3. Confirm **[ads.txt](https://ai-engineering-book.shivbhakta-dnyaneshwar1.workers.dev/ads.txt)** returns  
   `google.com, pub-…, DIRECT, f08c47fec0942fa0` (file: `public/ads.txt`).
4. Click **Verify** in AdSense again after a fresh deploy; crawlers can take **up to 24–48 hours**.

### “Couldn't verify your site”

**Server side (this repo) is usually fine once deployed.** Confirm:

- [https://ai-engineering-book.shivbhakta-dnyaneshwar1.workers.dev/ads.txt](https://ai-engineering-book.shivbhakta-dnyaneshwar1.workers.dev/ads.txt) → `200` and one `google.com, pub-…` line  
- View source on `/` → `adsbygoogle.js?client=ca-pub-…` and `google-adsense-account`

Then fix **AdSense UI** (most common miss):

1. **Sites** → open the site → URL must be **exactly**  
   `https://ai-engineering-book.shivbhakta-dnyaneshwar1.workers.dev`  
   (not `shivbhakta-dnyaneshwar1.workers.dev`, not missing `ai-engineering-book`, not `http://`).
2. If the URL is wrong: **remove** the site → **+ New site** → paste the URL above → **Save**.
3. On **Verify**, try methods in this order:
   - **Ads.txt snippet** (paste the line AdSense gives into `public/ads.txt` if it differs from what’s already live).
   - **AdSense code snippet** (same script already in every page `<head>`).
   - **Meta tag** → set `PUBLIC_GOOGLE_SITE_VERIFICATION` or `adsense.siteVerification`, redeploy, verify with meta.
4. After **Verify** succeeds, click **Request review** (verification ≠ approval).
5. Wait **a few hours** after each deploy before clicking Verify again.

| Check | What to do |
| --- | --- |
| Wrong URL in AdSense | Remove the site, re-add the **full** Workers URL above, then verify. |
| Snippet method keeps failing | Use **Ads.txt** or **Meta tag** method (see step 3). |
| HTML file method | Download the file from AdSense, commit it under `public/` (e.g. `public/google….html`), redeploy. |
| `workers.dev` still fails after correct URL + methods | Attach a **custom domain** to the same Worker, set `PUBLIC_SITE_URL` / `site.config.json` `siteUrl`, redeploy, register **that** URL in AdSense. |
| Stale deploy | Trigger **Create deployment** in Workers Builds after any config change. |

## 4. Local preview

Without `PUBLIC_ADSENSE_CLIENT` and without `site.config.json` → `adsense.clientId`, **no** AdSense script is emitted (normal for `npm run dev`).

```bash
PUBLIC_ADSENSE_CLIENT=ca-pub-XXXXXXXXXXXXXXXX npm run build && npm run preview
```

Auto Ads placement and payouts are controlled entirely in the AdSense dashboard after approval.