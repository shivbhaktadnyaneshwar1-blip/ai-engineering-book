# Author notes (not on the public book site)

How to edit parts, deploy, and snapshot editions. Readers only see **Start here** + **Parts** in the sidebar.

## Edit the book

- Chapters live in `src/content/docs/part-N/*.md`
- Frontmatter `title` + `description` only — no `# Part N` heading in the body (avoids double titles)
- New `part-*` folder → sidebar and home cards update automatically

```bash
npm run dev    # preview
npm run build  # production
```

## Deploy

- **GitHub Pages:** `README.md`, `PUSH.md`, `scripts/github-pages-deploy.yml`
- **Hostinger:** `docs/HOSTINGER.md`
- **Cloudflare Pages:** `docs/CLOUDFLARE_PAGES.md` — **no** `npx wrangler deploy` (static `dist/` only)

## Snapshots (optional, for you — not a reader page)

```bash
npm run version:snapshot -- --tag v0.2.0 --summary "what changed" --git-tag
```

Updates `archive/snapshots/` and `CHANGELOG.md`. Git history is always the real version control.