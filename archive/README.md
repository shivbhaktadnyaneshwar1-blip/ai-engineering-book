# Content archives

Each `v*` folder is a **frozen copy** of `src/content/docs/` at publish time.

Created by:

```bash
npm run version:snapshot -- --tag vX.Y.Z --summary "what changed"
```

Do not edit snapshots by hand — fix forward in `src/content/docs/` and cut a new snapshot when you want a new edition.