# Author notes (not on the public book site)

How to edit parts, deploy, and snapshot editions. Readers only see **Start here** + **Parts** in the sidebar.

## Edit the book

- Chapters live in `src/content/docs/part-N/*.md`
- Frontmatter `title` + `description` only — no `# Part N` heading in the body (avoids double titles)
- New `part-*` folder → sidebar and home cards update automatically

### Import from `~/Downloads/Book_PartN_*.md`

```bash
node scripts/import-book-part.mjs 4 ~/Downloads/Book_Part4_....md skills.md
```

Always remove from the published chapter (the import script does this):

- Glean `glean_provenance` YAML at the top
- Duplicate `# Part N — …` H1 in the body
- **Footer line** `*Co-authored with AI from Glean · gen:…*` — never ship that to readers

Then set `description` in frontmatter and run `npm run build`.

```bash
npm run dev    # preview
npm run build  # production
```

## Monetization (optional)

- **Google AdSense Auto Ads:** `docs/MONETIZATION.md` — set `PUBLIC_ADSENSE_CLIENT` on Cloudflare (or `adsense.clientId` in `site.config.json`), then redeploy.

## Deploy

- **GitHub Pages:** `README.md`, `PUSH.md`, `scripts/github-pages-deploy.yml`
- **Hostinger:** `docs/HOSTINGER.md`
- **Cloudflare Pages:** `docs/CLOUDFLARE_PAGES.md` — **no** `npx wrangler deploy` (static `dist/` only)

## Snapshots (optional, for you — not a reader page)

```bash
npm run version:snapshot -- --tag v0.2.0 --summary "what changed" --git-tag
```

Updates `archive/snapshots/` and `CHANGELOG.md`. Git history is always the real version control.