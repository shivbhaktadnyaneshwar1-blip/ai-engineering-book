# Push blocked on `.github/workflows/deploy.yml`

Error:

```text
refusing to allow an OAuth App to create or update workflow ... without `workflow` scope
```

Your Mac is using a GitHub login that is **not allowed to upload Actions workflows**. The repo and book files are fine.

## Fix (recommended): classic token with `workflow`

1. Log in on the web as **shivbhaktadnyaneshwar1-blip**.
2. Create a token: https://github.com/settings/tokens/new  
   - Note: `ai-engineering-book push`  
   - Expiration: your choice  
   - Scopes: **repo** + **workflow**
3. In Terminal:

```bash
cd ~/Documents/github-repo/ai-engineering-book
git push -u origin main
```

- Username: `shivbhaktadnyaneshwar1-blip`  
- Password: **paste the token**

4. If it never asks for a password, clear the saved login:  
   **Keychain Access** → search `github.com` → delete → run `git push` again.

## After push works

1. Repo → **Actions** → confirm **Deploy to GitHub Pages** runs.  
2. **Settings → Pages → Source: GitHub Actions**.  
3. Site: https://shivbhaktadnyaneshwar1-blip.github.io/ai-engineering-book/

## Plan B (no token): add workflow in the browser

Only if you first pushed a branch **without** `.github/workflows/` (advanced). Otherwise use the token above.

Paste workflow YAML from `scripts/github-pages-deploy.yml` into  
`.github/workflows/deploy.yml` via **Add file** on GitHub.