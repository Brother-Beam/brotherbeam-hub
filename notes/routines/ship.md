# Deploy

Run the tests (`notes/routines/test.md`). Push to `main` → Vercel deploys in about a minute. Env vars live in Vercel; the store's token lives in Railway. Never commit a secret, an email address, or the deploy-hook URL. After a push, check the live site at `https://brotherbeam-hub.vercel.app`, and for anything touching saved data or the email, check `/api/board`, `/api/meetings`, `/api/feedback` and `/api/digest?status=1` too.
