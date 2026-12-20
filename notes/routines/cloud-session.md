# Working from a Claude Code cloud session (Nate's and Pat's way in)

Mike decided on 2026-12-19 that all three founders change the hub through their own Claude Code. Mike works on his Mac and pushes to `main`. Nate and Pat work in cloud sessions (claude.ai/code, or the Code tab of the Claude app with **Cloud** chosen): a fresh Linux machine with this repo cloned, Node and `python3`, and nothing from anyone's own computer.

If you are in one, this is what differs from the other notes.

- **Tests:** `node tools/run-tests.mjs` runs all four (`notes/routines/test.md`). The `jsc` commands are for the Mac only.
- **Never push to `main`.** Work on the session's own branch and push that. The person then clicks **Create PR** in Claude and merges the pull request on GitHub once its **Tests** check is green. Merging is what puts the change live, about a minute later. One change to a pull request.
- **Start from the newest `main`** (`git fetch origin main`), and if `whatsnew.json` or `notes/state.md` conflicts when you bring `main` in, keep both sides, newest first. While a pull request conflicts with `main`, GitHub does not run its Tests check at all (seen 2026-12-20), so a check that never appears after a push usually means `main` has moved: bring it in and push again.
- **The live site** can only be reached if the person has allowed it. If a request to `brotherbeam-hub.vercel.app` fails with `CONNECT tunnel failed, response 403`, stop and tell them: in Claude, open the environment's settings, set **Network access** to **Limited**, add `brotherbeam-hub.vercel.app` on its own line under **Allowed domains**, and **Save changes**. Do not work around it, and do not report a live check you could not run.
- **`gh pr` commands do not work there,** so you cannot open or merge the pull request yourself. Say plainly that the next step is theirs.
- **What this machine does not have:** the email task and the founders' addresses (Mike's Mac), the settings and secrets at Vercel and Railway (Mike), and the store's own repo (`../api`). If a change needs one of them, do the part you can, say what is left, and put a line for Mike in `notes/state.md`.
- **The person prompting is the one who changed it.** Their first name goes in `builtBy`, and in `suggestedBy` too unless another founder asked for the change. Ask if you do not know who you are working with. Every change they would see on the hub gets its `whatsnew.json` entry, however small: that list is how the other two learn what changed and who changed it.
- **They are not programmers.** Report in plain words: what changed, what they will see on the hub, and the one thing they do next. Leave out file names unless they ask.

After the merge, check the live site as `notes/routines/ship.md` says, and tell them what you saw.
