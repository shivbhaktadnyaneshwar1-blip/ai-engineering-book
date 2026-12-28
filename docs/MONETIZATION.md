# Google AdSense (Auto Ads) on this book site

Set-and-forget ads for human readers — no manual ad slots. The site injects AdSense **only when** a publisher ID is configured.

## 1. Get approved in AdSense

1. [Google AdSense](https://www.google.com/adsense/) → add your live site URL (e.g. `https://ai-engineering-book.*.workers.dev` or your custom domain).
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

1. Open the live site → **View page source** → search for `adsbygoogle`.
2. In AdSense, check that the site status is active (can take hours after first deploy with the tag).

## 4. Local preview

Without `PUBLIC_ADSENSE_CLIENT` and without `site.config.json` → `adsense.clientId`, **no** AdSense script is emitted (normal for `npm run dev`).

```bash
PUBLIC_ADSENSE_CLIENT=ca-pub-XXXXXXXXXXXXXXXX npm run build && npm run preview
```

Auto Ads placement and payouts are controlled entirely in the AdSense dashboard after approval.