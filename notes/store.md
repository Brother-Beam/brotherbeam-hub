# Store keys (Railway, via `HUB_API_BASE` / `HUB_API_TOKEN`)

| Key | Shape | Written by |
|---|---|---|
| `beam-progress` | `{ items: { [stepId]: { status, by, at } }, messages: [{ id, by, at, text, re?, about?: { path, name }, files?: [{ path, name, size? }], folders?: ['name'], tags?, urgent? }], titles?: { [topicId]: { t, at } }, naming?: { [topicId]: { at, n } } }`. The three posts from before 2026-12-01 are stored without an `id` and stay that way. `titles` and `naming` appear only once there is something in them | `board.js`, and `outbox.js` for titles |
| `beam-meetings` | `{ meetings: [{ id, date, title, disc, decisions[], actionItems[], prog, by, at, source, files?: [{ path, name, size? }] }] }`. `files` is there only on a meeting that keeps a document | `meetings.js` only |
| `beam-feedback` | `{ feedback: [{ id, by, at, text, page, mailed?, mailClaim? }] }` — open suggestions only. `mailed` (when its alert went out, or `'skip'`) and `mailClaim` are private; `publicEntry()` strips them before anything reaches a browser | `feedback.js` only |
| `beam-feedback-closed` | `{ closed: [{ id, by, outcome, closedAt }] }` — a tally, never the text. `outcome` is `built`, `declined` or `moved` | auto-clean only |
| `beam-digest-state` | `{ lastSent, lastSentAt, lastVia, lastCounts, lastError, lastTest, claim, lastDaily, lastDailyAt, dailyClaim }` — `lastSent`/`claim` are the weekly summary's, `lastDaily`/`dailyClaim` the daily email's | `digest.js` and `outbox.js` |
| `beam-alert-state` | `{ seen: { posts, statuses, meetings, files, 'for-nate', 'for-pat' }, claim: { [kind]: time }, sent: [times] }` | `_lib/alerts.js` and `outbox.js` |
| `beam-progress-sandbox`, `beam-meetings-sandbox` | same shapes as the real two | `board.js` / `meetings.js` with `?sandbox=1` (test data only) |

The store has **versioned writes** (see `../api/CLAUDE.md`). Every write to every key goes through `kvUpdate(key, change)`, which reads, applies the change, writes with the version it read, and retries on a conflict. Never write a key any other way. `change()` may run more than once, so it must be free of side effects that add up.

Nothing is ever dropped to make room. Each value has to fit the store's 200 KB limit (`STORE_LIMIT` in `logic.js` stops at 190,000 characters); when a board post or a meeting would not fit, it is refused with a message telling them to ask Mike. That is a long way off (hundreds of ordinary posts, well over a hundred meetings), but when it comes the fix is to move older entries to an archive key, not to raise the limit or trim silently.

What the pages keep in `localStorage` (`bb-progress-local`, `bb-board-local`, `bb-meetings-local`) is only the last copy the server sent, shown if the server cannot be reached. It is never used to save.

## The other repo

`brotherbeam-api` (checked out beside this one at `../api`) — the shared store: Express + Postgres on Railway, one `kv` table with versioned writes, bearer-token protected. Every push to its `main` deploys.
