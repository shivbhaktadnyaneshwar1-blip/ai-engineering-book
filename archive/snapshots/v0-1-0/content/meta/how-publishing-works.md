---
title: How publishing works
description: Repo, free GitHub Pages, and keeping older versions of chapters.
sidebar:
  order: 2
---

Free sites **do not** magically version your writing. They only **build and host** what you put in a Git repo. This project wires that up for you.

## What runs automatically

1. You push to the `main` branch on GitHub.
2. **GitHub Actions** runs `npm run build` and uploads the site to **GitHub Pages**.
3. Starlight turns each Markdown file under `src/content/docs/` into a page (search + sidebar included).

No server bill. HTTPS and deploy are free on GitHub Pages for public repos.

## What you do locally

| Task | Command |
| --- | --- |
| Preview site | `npm run dev` → open `http://localhost:4321` |
| Edit Part 0 | `src/content/docs/part-0/foundations.md` |
| Production build | `npm run build` |

Before the first deploy, set your GitHub username in **`site.config.json`** (`github.owner`). That sets the Pages URL to `https://<owner>.github.io/ai-engineering-book/`.

## Keeping previous versions (on purpose)

**Every commit** is already history in Git. For **reader-facing** snapshots (frozen editions):

```bash
npm run version:snapshot -- --tag v0.2.0 --summary "Part 1 first draft"
# optional: also create a git tag
npm run version:snapshot -- --tag v0.2.0 --summary "..." --git-tag
```

That command:

- Copies all docs into `archive/snapshots/v0.2.0/` in the repo (source backup).
- Copies a browsable tree to `src/content/docs/versions/v0.2.0/` (linked from [Version history](/meta/version-history/)).
- Updates `src/data/versions.json` and prepends `CHANGELOG.md`.

Then commit, push, and optionally `git push origin v0.2.0`.

## First-time GitHub setup

1. Create an empty repo on GitHub named `ai-engineering-book` (no README).
2. From this folder:

```bash
git remote add origin git@github.com:YOUR_GITHUB_USERNAME/ai-engineering-book.git
git push -u origin main
```

3. On GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

After the first workflow run, the site is live at the URL above.