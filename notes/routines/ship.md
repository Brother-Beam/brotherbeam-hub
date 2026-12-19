# Deploy

Run the tests (`notes/routines/test.md`). Push to `main` → Vercel deploys in about a minute. Env vars live in Vercel; the store's token lives in Railway. Never commit a secret, an email address, or the deploy-hook URL. After a push, check the live site at `https://brotherbeam-hub.vercel.app`, and for anything touching saved data or the email, check `/api/board`, `/api/meetings`, `/api/feedback` and `/api/digest?status=1` too.

## What guards `main` (since 2026-12-19)

- **The Tests check** (`.github/workflows/tests.yml`) runs `node tools/run-tests.mjs` on every pull request and every push to `main`.
- **`main` is protected:** a change gets in through a pull request whose Tests check is green. No approval from a second person is needed (Mike, 2026-12-19: each founder puts their own change live). Force pushes and deleting the branch are off.
- **Mike is the owner and is not bound by it,** so a session on his Mac still pushes to `main` as before. Tests then run after the push, so run them first, as always.
- **Vercel builds a preview of every branch** and comments its address on the pull request. It is behind Vercel's own sign-in, so only Mike can open it. Nate and Pat should ignore that link. Whether a preview reads the live store has not been looked at.

