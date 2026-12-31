# Google sign-in (Cloudflare Worker, no database)

**Sign in with Google** on `learnaiwithdanny.in`. When OAuth secrets are set, **humans** hitting a book HTML page are **redirected to Google login** automatically (no corner button required). **Crawlers** (Googlebot, AdsBot-Google, Mediapartners-Google, Bingbot, `CF-Verified-Bot`, …) still receive public HTML for **AdSense / SEO**. Set `AUTH_GATE=0` on the Worker to turn the redirect off and keep the site fully public.

| Piece | Role |
| --- | --- |
| **Worker** (`worker/google-auth.js`) | `/auth/login`, `/auth/callback`, `/auth/logout`, `/auth/session` |
| **Session** | Signed JWT in `HttpOnly` cookie (`SESSION_SECRET`) — no KV, no DB |
| **Static site** | All chapters served from `dist/` without auth |
| **UI** | `public/auth-ui.js` + `PUBLIC_AUTH_UI` at build time |

Use sign-in later for bookmarks, progress, comments, etc. Do **not** gate book HTML behind login if you rely on AdSense.

## 1. Google Cloud Console

1. [Google Cloud Console](https://console.cloud.google.com/) → **APIs & Services** → **Credentials**.
2. **OAuth consent screen** → External (or Internal if Workspace) → add scopes `openid`, `email`, `profile`.
3. **Create credentials** → **OAuth client ID** → **Web application**.
4. **Authorized JavaScript origins:** `https://learnaiwithdanny.in` (add `https://www.learnaiwithdanny.in` only if you do not redirect www → apex)
5. **Authorized redirect URIs** — **exact** string (no trailing slash):

   `https://learnaiwithdanny.in/auth/callback`

   After deploy, confirm: `https://learnaiwithdanny.in/auth/debug` → JSON `redirectUri` must match Google character-for-character.

6. Copy **Client ID** and **Client secret**.

### `Error 400: redirect_uri_mismatch`

Google’s registered URI ≠ what the Worker sends. Fix:

1. Open `https://learnaiwithdanny.in/auth/debug` and copy `redirectUri`.
2. Google Cloud → **Credentials** → your **Web** OAuth client (not Desktop/iOS).
3. Under **Authorized redirect URIs**, paste that value. **Save** — wait 1–2 minutes.
4. Retry incognito. Common mistakes: `http` vs `https`, trailing `/callback/`, `www.` prefix, wrong OAuth client ID in Cloudflare.

Do not add `workers.dev` as a redirect URI — the Worker redirects `*.workers.dev` to the custom domain first.

## 2. Cloudflare Workers Builds env vars

**Workers & Pages** → `ai-engineering-book` → **Settings** → **Variables and Secrets** → **Production**:

> **“Google sign-in is not configured”** / `/auth/debug` all `false` → the **live Worker** has no OAuth secrets at runtime.  
>
> **Two places in Cloudflare (easy to mix up):**
> - **Settings → Build → Build variables and secrets** — visible during CI only (`process.env` in build/deploy commands). **Not** available to `env.*` on live requests unless you upload them (see below).
> - **Settings → Variables and secrets** (left menu, **sibling of Build**, not inside it) — runtime `env.*` immediately after deploy + **Retry**.
>
> **Easiest if you already use Build variables:** set Workers Builds **Deploy command** to  
> `node scripts/wrangler-deploy.mjs`  
> (not plain `npx wrangler deploy`). That uploads `GOOGLE_*` and `SESSION_SECRET` from Build env onto the Worker on every deploy.
>
> Diagnose: `https://learnaiwithdanny.in/auth/debug` → all three `has*` must be `true`.

| Name | Type | Value |
| --- | --- | --- |
| `GOOGLE_CLIENT_ID` | Secret | From Google |
| `GOOGLE_CLIENT_SECRET` | Secret | From Google |
| `SESSION_SECRET` | Secret | Random string, 32+ chars (`openssl rand -base64 32`) |
| `AUTH_ALLOWED_EMAILS` | Secret or plain | Optional — comma-separated allowlist, e.g. `you@gmail.com,friend@gmail.com`. Leave unset to allow any verified Google account. |
| `AUTH_GATE` | Plain | Optional — default **on** when OAuth is configured. Set `0` to disable login redirect (public site). |
| `PUBLIC_AUTH_UI` | Plain | Optional — signed-in chip in the corner. Login works without it (gate redirects straight to Google). |

Redeploy after any change (`git push` or **Create deployment**).

**Two layers (common miss):**

1. **Sign-in button on pages** — decided at **`npm run build`** (`auth.ui` / `PUBLIC_AUTH_UI`). Without this, OAuth code can be live on the Worker but readers see no button.
2. **Google redirect actually works** — **`GOOGLE_CLIENT_ID`**, **`GOOGLE_CLIENT_SECRET`**, **`SESSION_SECRET`** on the Worker at **runtime**. Without these, `/auth/login` returns “not configured”.

## 3. Local behaviour

| Command | Auth |
| --- | --- |
| `npm run dev` | No Worker — `/auth/*` missing unless you use Wrangler |
| `npm run build && npx wrangler dev` | Full flow against localhost (add `http://localhost:8787/auth/callback` in Google for testing only) |

Without `PUBLIC_AUTH_UI`, no sign-in bar appears locally (default).

## 4. AdSense + login gate

- **Crawlers** listed in `worker/bot.js` (Google AdSense bots, `Googlebot`, common AI bots like `GPTBot` / `ClaudeBot`, plus `CF-Verified-Bot`) get book HTML **without** Google sign-in. Humans are redirected to OAuth.
- **`/privacy/`, `/about/`, and `/contact/`** are always public for humans and crawlers (no sign-in, no auth UI bar). Use these for AdSense policy review and reader contact.
- **`/auth/login` etc.** are only for humans; bots never need them.
- **Logged-in humans** get HTML with the session cookie.
- **Do** keep `ads.txt`, `robots.txt`, sitemaps, and static assets (`/_astro/`, `/pagefind/`) public.
- **Risk:** gating humans while showing crawlers the full book can conflict with some Google policies if misused; use an allowlist (`AUTH_ALLOWED_EMAILS`) if the book is meant to stay semi-public.

## 5. Login audit logs (who signed in)

Each sign-in writes one **JSON line** to the Worker log (no database):

```json
{"auth":true,"event":"login_success","ts":"2026-12-30T12:00:00.000Z","email":"reader@gmail.com","sub":"…","name":"…"}
```

Other events: `login_denied` (with `email` + `reason`), `login_failed`, `logout`, `login_invalid_state`, `login_oauth_error`.

**Where to view**

1. **Observability** → **Workers** → `ai-engineering-book` → search `login_success` or `"auth":true` (requires `observability.logs.enabled` in `wrangler.toml` + redeploy).
2. **Workers & Pages** → `ai-engineering-book` → **Logs** for live tail while someone signs in.
3. Long-term retention: enable **Logpush** (R2, S3, etc.) on the account if you want a searchable archive.

`/auth/session` is not logged on every page load (too noisy). Only login callback, denied attempts, and logout.

## 6. Verify after deploy

1. Open `https://learnaiwithdanny.in/` → bottom-right **Sign in with Google**.
2. Complete Google sign-in → returns to same page; bar shows your name.
3. `curl -s https://learnaiwithdanny.in/auth/session` → `401` when logged out.
4. View source on a chapter → still has AdSense script when configured.
5. After a test login, open **Logs** and confirm a `login_success` line with your email.