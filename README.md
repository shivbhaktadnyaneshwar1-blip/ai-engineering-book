# Applied AI Engineering (book site)

Part 0 (**Foundations**) plus room for RAG, MCP, agentic AI, and evaluation — served as a static site on **free GitHub Pages**.

**Local path:** `~/Documents/github-repo/ai-engineering-book`

## Quick start

```bash
npm install
npm run dev
```

Edit the book at `src/content/docs/part-0/foundations.md`.

## Publish (free)

1. Create repo [`ai-engineering-book`](https://github.com/new) on GitHub (empty, no README) under **shivbhaktadnyaneshwar1-blip**.
2. Push `main`:
   `git remote add origin git@github.com:shivbhaktadnyaneshwar1-blip/ai-engineering-book.git && git push -u origin main`
3. Enable **Pages → GitHub Actions** (see `src/content/docs/meta/how-publishing-works.md`).

Every push to `main` redeploys the site.

## Freeze an edition (old version for readers)

```bash
npm run version:snapshot -- --tag v0.2.0 --summary "describe changes" --git-tag
git add -A && git commit -m "Snapshot v0.2.0" && git push && git push origin v0.2.0
```

Details: [How publishing works](src/content/docs/meta/how-publishing-works.md) on the site.

## Structure

| Path | Purpose |
| --- | --- |
| `src/content/docs/` | Live chapters (Markdown) |
| `archive/snapshots/` | Frozen copies per `v*` tag |
| `src/data/versions.json` | Manifest for version history page |
| `CHANGELOG.md` | Human-readable release notes |
| `.github/workflows/deploy.yml` | CI → GitHub Pages |