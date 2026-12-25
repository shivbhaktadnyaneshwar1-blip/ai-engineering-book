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
| Edit a part | `src/content/docs/part-N/*.md` (sidebar auto-updates) |
| Production build | `npm run build` |

When you paste a part from Glean, put the name in frontmatter `title` only — **do not** add `# Part N …` in the body (Starlight already renders the title once).

This repo is configured for **`shivbhaktadnyaneshwar1-blip`** in `site.config.json`. Pages URL: `https://shivbhaktadnyaneshwar1-blip.github.io/ai-engineering-book/`.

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
git remote add origin https://github.com/shivbhaktadnyaneshwar1-blip/ai-engineering-book.git
git push -u origin main
```

3. On GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

### If push fails: `workflow scope`

Some logins (Cursor / VS Code OAuth) cannot upload `.github/workflows/*`. Fix:

1. Open [Personal access tokens (classic)](https://github.com/settings/tokens/new) while logged in as **shivbhaktadnyaneshwar1-blip**.
2. Scopes: **repo** and **workflow**.
3. Push again; when asked for a password, paste the **token** (not your GitHub password).

On Mac, if it keeps using the old login: **Keychain Access** → search `github.com` → delete the old entry → `git push` again.

**Plan B:** After a successful push **without** the workflow file, on GitHub click **Add file** → path `.github/workflows/deploy.yml` → paste from `scripts/github-pages-deploy.yml` in this repo.

After the first workflow run, the site is live at the URL above.