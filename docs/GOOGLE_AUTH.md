# Google sign-in (Cloudflare Worker, no database)

Optional **Sign in with Google** for `learnaiwithdanny.in`. The book stays **fully public** — no login wall — so **Google AdSense** and crawlers behave the same as before.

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
4. **Authorized JavaScript origins:** `https://learnaiwithdanny.in`
5. **Authorized redirect URIs:** `https://learnaiwithdanny.in/auth/callback`
6. Copy **Client ID** and **Client secret**.

Do not add `workers.dev` as a redirect URI — the Worker redirects `*.workers.dev` to the custom domain first.

## 2. Cloudflare Workers Builds env vars

**Workers & Pages** → `ai-engineering-book` → **Settings** → **Variables** (Production):

| Name | Type | Value |
| --- | --- | --- |
| `GOOGLE_CLIENT_ID` | Secret | From Google |
| `GOOGLE_CLIENT_SECRET` | Secret | From Google |
| `SESSION_SECRET` | Secret | Random string, 32+ chars (`openssl rand -base64 32`) |
| `AUTH_ALLOWED_EMAILS` | Secret or plain | Optional — comma-separated allowlist, e.g. `you@gmail.com,friend@gmail.com`. Leave unset to allow any verified Google account. |
| `PUBLIC_AUTH_UI` | Plain | Optional — `1` forces UI on; `0` forces off. If unset, `site.config.json` → `"auth": { "ui": true }` turns the sign-in bar on at build time. |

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

## 4. AdSense

- **Do:** keep all book pages readable without cookies.
- **Do:** keep `adsbygoogle.js` in `<head>` for everyone (existing `PUBLIC_ADSENSE_CLIENT` / `site.config.json`).
- **Don’t:** put chapters behind `401` or Cloudflare Access on the whole site.
- Optional sign-in in a corner is fine; a **paywall on content** is not.

## 5. Login audit logs (who signed in)

Each sign-in writes one **JSON line** to the Worker log (no database):

```json
{"auth":true,"event":"login_success","ts":"2026-12-30T12:00:00.000Z","email":"reader@gmail.com","sub":"…","name":"…"}
```

Other events: `login_denied` (with `email` + `reason`), `login_failed`, `logout`, `login_invalid_state`, `login_oauth_error`.

**Where to view**

1. **Cloudflare dashboard** → **Workers & Pages** → `ai-engineering-book` → **Logs** (live tail while someone signs in).
2. **Observability** → Workers → filter by worker name; search log text for `"event":"login_success"` or `"auth":true`.
3. Long-term retention: enable **Logpush** (R2, S3, etc.) on the account if you want a searchable archive.

`/auth/session` is not logged on every page load (too noisy). Only login callback, denied attempts, and logout.

## 6. Verify after deploy

1. Open `https://learnaiwithdanny.in/` → bottom-right **Sign in with Google**.
2. Complete Google sign-in → returns to same page; bar shows your name.
3. `curl -s https://learnaiwithdanny.in/auth/session` → `401` when logged out.
4. View source on a chapter → still has AdSense script when configured.
5. After a test login, open **Logs** and confirm a `login_success` line with your email.