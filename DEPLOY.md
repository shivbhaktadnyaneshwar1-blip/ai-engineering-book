# How to publish (skip broken Cloudflare Worker)

Your Cloudflare log is a **Worker** with `npx wrangler deploy`. Settings often **won’t save** (“Invalid request body”). **Don’t retry that deployment** — the timestamp stays `19:06:08` because nothing changed.

**Use GitHub Pages** (auto deploy on every `git push` to `main`).

## One-time setup (5 minutes)

1. Push this repo (includes `.github/workflows/deploy.yml`).

2. Open:  
   `https://github.com/shivbhaktadnyaneshwar1-blip/ai-engineering-book/settings/pages`

3. **Build and deployment → Source:** choose **GitHub Actions** (not “Deploy from a branch”).

4. **Actions** tab → wait for **Deploy to GitHub Pages** to go green.

5. Site:  
   **https://shivbhaktadnyaneshwar1-blip.github.io/ai-engineering-book/**

If push is blocked for workflow files, add `.github/workflows/deploy.yml` on github.com (**Add file**) and paste from this repo.

## Cloudflare

- **Delete** or disconnect Git from the **Worker** `ai-engineering-book`, OR
- Create a **new Pages** project (not Worker) and point your domain there later.

Worker + Wrangler is wrong for this static book.