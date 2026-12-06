# Beam hub

Internal work hub for **Beam**, an advisory firm that helps good businesses through their next big change (succession, technology, scaling). Founders: **Nate**, **Pat**, **Mike**. When a client is ready for it, Beam deploys an AI agent called **Scotty** into the business. Read `index.html` (the Vision) first; it is the company in one page.

The repo/project is still named `brotherbeam-hub` for historical reasons; the company is **Beam**. This repo is **public**.

## Who this is for

The three founders **use** this hub like a shared drive and a meeting log. They do not edit it. Mike maintains it, through Claude Code. Do NOT add any "open this in Claude and change any page" language; that contradicts how the team works. When a founder wants something changed they send it from the **Suggest a change** box, and it reaches Mike through the queue described below.

## The suggestion loop (read this before changing anything)

This is the hub's change process. Follow it every time; it is what keeps the queue clean without anyone tidying it.

1. A founder sends a suggestion from the box at the bottom of any page. It is stored in the queue and shown on Our RoadMap. (Founders also ask for things in board posts; treat those the same way, without a `resolves` id.)
2. Mike asks for it to be built (or says to pass on it). List what is open, with ids:
   ```bash
   curl -s https://brotherbeam-hub.vercel.app/api/feedback
   ```
3. **If you build it:** in the *same commit* as the change, add an entry to the top of `entries` in `whatsnew.json`:
   ```json
   { "id": "short-slug", "at": "2026-12-01T18:00:00Z", "title": "What it is", "what": "One or two plain sentences on what it does.", "suggestedBy": "Nate", "resolves": ["f…the suggestion id…"] }
   ```
   `at` must be the current time in UTC, **not in the future** (the weekly email skips future-dated entries). `resolves` may hold several ids. Leave `suggestedBy` empty if nobody asked.
4. **If the answer is no:** add the suggestion's id to the `declined` list in `whatsnew.json`. Nothing else.
   **If it was a message for the others and not a change to the hub** (two of Pat's were, sent while the box still looked like a post box): only on Mike's say-so, post it on the board under the sender's name exactly as written, with a last line saying it was moved (`[Moved here from Suggest a change, where Pat sent it on Dec 3.]`); as a comment on the file if it is about a Library file. Rehearse the post on the sandbox first. Then add its id to the `moved` list in `whatsnew.json`. It clears like the others, and the emails say "moved to the Message Board" where a declined one would say "passed on".
5. Deploy. That is the whole clean-up. The moment the deploy is live, `/api/feedback` sees the id in the shipped `whatsnew.json` and deletes that suggestion from the queue; the entry appears under What's new on the Guide, a dot shows next to Guide in everyone's menu, and it goes in that day's daily email and the next Sunday email.

**Never** build a suggestion without adding its id to `resolves`, and never tell Mike a suggestion is handled without doing step 3 or 4. There is no remove button and there must not be one: Mike explicitly does not want clean-up to depend on someone remembering to click. Ids listed in `whatsnew.json` that are already gone from the queue are harmless; leave them.

Every new feature gets a `whatsnew.json` entry even when nobody suggested it. Write `what` for a non-technical founder: what it does for them, not how it works.

When a change adds or alters an email, say so in `whatsnew.json` like any other feature. The emails were first announced there on 2026-11-26, after a real test alert had gone through the Claude task and been read back from Mike's mailbox.

## The pages (static HTML, no build step)

Each page is one self-contained file: inline `<style>` with the brand tokens, the shared nav bar, then the content. The seven live pages, grouped as they appear in the nav:

- `guide.html` — **Guide** (how to use the hub; **What's new** at the top) · `index.html` — **Our Vision** (the company)
- `progress.html` — **Our RoadMap** (roadmap steps from `roadmap.json` and the read-only **Suggestions for the hub** queue) · `board.html` — **Message Board** (a forum: a list of AI-titled topics, each opening as its own thread with replies, tags, documents, and "Email all three of us"; its own tab since 2026-12-01, when Nate asked for one clear place to talk; see "The Message Board" below) · `documents.html` — **Our Library** (private file store; every file has **View**, which shows it on the page with nothing downloaded, and a **Comment** link to its own thread on the board; see "Files and the board" and "View" below) · `meetings.html` — **Meeting Minutes** (AI-notes parser)
- `build.html` — **How I built this** (plain-language explainer for the founders)

Nav is three color-coded groups separated by `.divi` dividers, with neon hover/active glow (cyan `#2DE2E6`, hot pink `#FF2E88`, purple `#B14EFF`). It is duplicated in each page's markup + `<style>`; change all seven together.

Brand: font **Jost**. Tokens per page — paper `#F3F5F7`, ink `#141B22`, muted `#5A6775`, accent `#1F5EFF`, good `#0FA37F`, ochre `#B7791F`. Keep `noindex` on every page. Voice: plain complete sentences, first person plural.

### Writing (Nate's standard)

Nate drafted a writing standard for Beam (draft v4) and reviewed every page against it. Mike approved applying the wording rewrites on 2026-12-01 and they are in. Write new copy the same way, on the pages and in `whatsnew.json`:

- Plain words an owner would use. Not "navigate", "transformation", "heavy lifting", "parse" (the meetings page **files** notes).
- Say a thing once. "Nothing to install" and "the queue clears itself" live on the Guide; "this hub is a small version of what we sell" lives at the end of `build.html`. Do not repeat them elsewhere.
- No contrast built for effect ("not X, but Y", "no tickets, no spec"), no list of three chosen for rhythm, no slogan or short dramatic sentence, no sentence that announces what follows ("Here is what…"), no reassurance ("safely", "never"), no claim about other advisors.
- No em dashes in page copy: use a colon, a semicolon, brackets or two sentences.
- A button named in the Guide is named exactly as it reads on the page. The meetings button is **Add to the timeline**.

Left as they were, because they are decisions for the three founders and not wording. Do not change them unless Mike says so: the three bios on `index.html`, the Scotty section and every place Scotty is named, what the Vision page covers, the emoji in the nav, the Guide's line about sending the Vision page to someone, and the headings "Progress" and "Meetings" (the nav says Our RoadMap and Meeting Minutes).

### Shared across pages

- **`hub.js`** — loaded last by every page (`<script src="hub.js" defer></script>`). It builds **Suggest a change** (posts to `/api/feedback`): a dark strip across the foot of the page, in the ochre of the suggestions queue, closed until its button is clicked. It is drawn that way on purpose (Mike, 2026-12-05): while it was a white card with a name box and a text box it looked like the post box on the board, and two notes meant for the board were sent from it. Keep it unlike every box that is for talking. It also handles **What's new** (fills the list on the Guide; elsewhere puts a dot next to Guide in the nav when there is an entry this device has not seen, tracked in `localStorage` `bb-whatsnew-seen`). It also defines `window.BeamLibrary`, the one way a page adds a file to the Library or links to one (`upload(file, onProgress)`, `href(path)`, `page(path)`, `name(path)`, `size(n)`, `unlocked()`): Our Library uses it for its own uploads and the Message Board for a document posted in a thread. Anything that must behave the same on every page goes here, not pasted into seven files. Page scripts run before `hub.js` (it is deferred and last), so they look `window.BeamLibrary` up when they need it, never at the top.
- **`whatsnew.json`** — the changelog, and the source of truth for auto-clean. `{ entries: [{ id, at, title, what, suggestedBy, resolves[] }], declined: [], moved: [] }`. Read by `hub.js`, by `/api/feedback` (auto-clean) and by the daily and weekly emails.
- **`roadmap.json`** — the roadmap steps (`now` / `next`, each `{ id, own, c, t, d }`). Read by `progress.html` and by the emails, so they can never disagree. Statuses are stored per `id` in `beam-progress`; do not reuse an id for a different step.

## Backend (Vercel serverless functions in `api/`)

- `board.js` — one stored value shared by two pages: the roadmap statuses (`items`, shown on `progress.html`) and the board posts (`messages`, shown on `board.html`). `GET` returns `{ items, messages, people }`; `POST { action: 'post', by, text, re?, about?, files?, tags?, urgent? }` adds a post (`re` makes it a reply; `about: { path }` makes it a comment on a Library file; `files: [{ path, size? }]` are documents posted with it) and returns `{ board, post }`; `POST { action: 'status', id, status, by }` sets one roadmap step's status (the id must exist in `roadmap.json`); `POST { action: 'title' }` has the AI name any topic that has no title yet.
- `meetings.js` — the meeting log. `GET` returns `{ meetings }`; `POST { action: 'add', meeting }` appends one (the server assigns its `id` and `at`); `POST { action: 'remove', id }` takes one out.
- `feedback.js` — the suggestions queue. `GET` returns `{ open, count }` after auto-clean; `POST { by, text, page }` adds one. Browsers can only read and add.
- `outbox.js` — the email the hub has ready, for the scheduled Claude task to collect and send (see "Email" below).

No page ever sends a whole stored value back. Every page sends one small action, the endpoint applies it with `kvUpdate()` to whatever is stored at that moment, and replies with the up-to-date value, which the page then shows. That is what makes it safe for the three of them to use the hub at the same time. There is deliberately no generic "save this key" endpoint any more (the old `api/tasks.js` was removed): do not add one, and do not make a page keep state that it later writes back.
- `digest.js` — previews of the weekly and daily emails, and the weekly send if the hub ever has its own sender (below).
- `parse-notes.js` — sends pasted meeting notes to the Anthropic API and returns `{title, discussed, decisions[], actionItems[{item,owner}]}`. Env: `ANTHROPIC_API_KEY`. Model `claude-opus-5-5`. `_lib/titles.js` uses the same key and model to name Message Board topics. Both call the API with plain `fetch`, no SDK, so the build has nothing to install.
- `blob-upload.js` / `blob-list.js` / `blob-delete.js` / `blob-get.js` / `blob-view.js` — the Library's file store on **Vercel Blob**. Env: `BLOB_READ_WRITE_TOKEN`. Listing is also how a new upload is noticed, and it says how each file can be shown (`view`). `blob-get.js` downloads a file; `blob-view.js` shows one in the browser by redirecting to a signed address in the store (see "View" below). `blob-get.js` answers a link to a file that has been removed with a short page a person can read, because posts on the board keep pointing at files.
- `_lib/logic.js` — all the rules, pure (no imports, no I/O): validating a suggestion, which suggestions are closed, which ones still need an alert, the board and meeting actions, when the weekly and daily emails are due, and composing every email. `_lib/store.js` — I/O: `kvGet`, `kvUpdate`, `loadSiteJson`, `reconcileSuggestions` (the auto-clean). `_lib/alerts.js` — notices new posts, statuses, meetings and files. `_lib/week.js` — gathers what the weekly summary is built from. `_lib/titles.js` — asks the AI for topic titles and stores them. `_lib/mail.js` — sending, used only if the hub is ever given its own sender. Files under `api/_lib` are not routes.

### Store keys (Railway, via `HUB_API_BASE` / `HUB_API_TOKEN`)

| Key | Shape | Written by |
|---|---|---|
| `beam-progress` | `{ items: { [stepId]: { status, by, at } }, messages: [{ id, by, at, text, re?, about?: { path, name }, files?: [{ path, name, size? }], tags?, urgent? }], titles?: { [topicId]: { t, at } }, naming?: { [topicId]: { at, n } } }`. The three posts from before 2026-12-01 are stored without an `id` and stay that way. `titles` and `naming` appear only once there is something in them | `board.js`, and `outbox.js` for titles |
| `beam-meetings` | `{ meetings: [{ id, date, title, disc, decisions[], actionItems[], prog, by, at, source }] }` | `meetings.js` only |
| `beam-feedback` | `{ feedback: [{ id, by, at, text, page, mailed?, mailClaim? }] }` — open suggestions only. `mailed` (when its alert went out, or `'skip'`) and `mailClaim` are private; `publicEntry()` strips them before anything reaches a browser | `feedback.js` only |
| `beam-feedback-closed` | `{ closed: [{ id, by, outcome, closedAt }] }` — a tally, never the text. `outcome` is `built`, `declined` or `moved` | auto-clean only |
| `beam-digest-state` | `{ lastSent, lastSentAt, lastVia, lastCounts, lastError, lastTest, claim, lastDaily, lastDailyAt, dailyClaim }` — `lastSent`/`claim` are the weekly summary's, `lastDaily`/`dailyClaim` the daily email's | `digest.js` and `outbox.js` |
| `beam-alert-state` | `{ seen: { posts, statuses, meetings, files, 'for-nate', 'for-pat' }, claim: { [kind]: time }, sent: [times] }` | `_lib/alerts.js` and `outbox.js` |
| `beam-progress-sandbox`, `beam-meetings-sandbox` | same shapes as the real two | `board.js` / `meetings.js` with `?sandbox=1` (test data only) |

The store has **versioned writes** (see `../api/CLAUDE.md`). Every write to every key goes through `kvUpdate(key, change)`, which reads, applies the change, writes with the version it read, and retries on a conflict. Never write a key any other way. `change()` may run more than once, so it must be free of side effects that add up.

Nothing is ever dropped to make room. Each value has to fit the store's 200 KB limit (`STORE_LIMIT` in `logic.js` stops at 190,000 characters); when a board post or a meeting would not fit, it is refused with a message telling them to ask Mike. That is a long way off (hundreds of ordinary posts, well over a hundred meetings), but when it comes the fix is to move older entries to an archive key, not to raise the limit or trim silently.

What the pages keep in `localStorage` (`bb-progress-local`, `bb-board-local`, `bb-meetings-local`) is only the last copy the server sent, shown if the server cannot be reached. It is never used to save.

## Email: written by the hub, delivered by Claude

**The decision (Mike, 2026-11-26): no email password is stored at Vercel.** He was offered the hub sending its own email with a Gmail app password and said no. Do not suggest it again unless he raises it. Email is therefore delivered by a scheduled Claude task on Mike's Mac, through the Gmail connection he already has in Claude.

The split of work is deliberate: **the hub decides and writes; Claude only collects and sends.** Every rule (what is news, who it is from, what the email says, when the weekly summary is due) lives in `logic.js` and is tested. The scheduled task contains no rules, only "collect, send, report".

What gets emailed:

| What | To | When it is ready |
|---|---|---|
| A suggestion from the box on any page | Mike | as soon as it is sent |
| A board post, a roadmap status change, a meeting logged, a file uploaded to the Library | Mike | as soon as it happens |
| A board post that tags Nate or Pat, or was sent to all three ("nudges") | that person; for "all three", the two who did not post it | as soon as it is posted |
| The daily email | all three | from 6 PM Mountain on a day when something changed, until noon the next day. Never for a Sunday |
| The weekly summary | all three | from Sunday 6 PM Mountain until Wednesday 6 PM, written as of Sunday 6 PM |

**The daily email** (added 2026-12-01, Nate's suggestion) covers the 24 hours up to 6 PM Mountain: board posts, files, meetings, roadmap status changes, suggestions sent, and anything new in `whatsnew.json`. It is the same template as the weekly summary with `compose(data, asOf, { daily: true })`, and `dailyDue()` in `logic.js` decides when it is owed. A day with nothing in it is recorded as done (`lastDaily`) and no email is written, so nobody gets an empty one. Sunday has none because the weekly summary goes that evening. Unlike the alerts, it includes Mike's own activity: it is for all three.

Mike is not emailed alerts about his own posts, status changes, meetings or uploads. "His own" means the name typed starts with Mike or Michael (`ADMIN_NAMES` in Vercel changes the list). The Library page sends the remembered name in an `x-hub-by` header after its own upload, which is how an upload gets an owner.

**The outbox, `/api/outbox`** (needs `?pw=scooter`):
- `GET` returns `{ mail: [{ key, to, subject, text, html? }] }`: everything ready right now. `to` is a role (`mike`, `nate`, `pat` or `everyone`), never an address. `html` is left out when it is over 12 KB (the weekly summary; a busy day's daily email can be too), because whoever delivers has to hand the body to the mail tool; the plain text goes instead.
- Collecting **claims** each email for a few minutes so two collectors cannot both send it. `POST { sent: [keys] }` records it for good. If the collector never reports back, the claim lapses and the email is offered again: nothing is lost, at worst something goes twice.
- `GET ...&dry=1` shows what is waiting and changes nothing. Add `&now=2026-11-30T01:30:00Z` to see what would be waiting at another moment (for example a Sunday evening). Add `&sandbox=1` to a dry run and it reads the sandbox board instead of the real one: that is how to see the emails a tagged or "all three" post would cause without making a real post. `sandbox=1` is ignored on a real collection.

**The scheduled task** is `beam-hub-email`, on Mike's Mac, not in this repo: `~/.claude/scheduled-tasks/beam-hub-email/SKILL.md` (the `mcp__scheduled-tasks__*` tools list, edit and run it). It runs every hour at nine minutes past (Mike chose hourly), in Auto mode. Its first run, on 2026-11-26, delivered a test alert in about 40 seconds. Its prompt holds the three email addresses and which role (`mike`, `nate`, `pat`, `everyone`) means which, which is why they never need to be in this public repo or in Vercel. A role the prompt does not know is skipped and stays waiting, so adding a role here means adding it to that prompt too. It only runs while the Claude app is open; anything that became ready while it was closed is delivered at the next run, which is exactly what the claim-and-catch-up design is for. If Mike reports missing or duplicate email, check the task's run history first, then `/api/outbox?pw=scooter&dry=1`.

How "news" is tracked: suggestions carry private marks (`mailed`, `mailClaim`) in `beam-feedback`; everything else uses one small value, `beam-alert-state`, holding per kind the time of the newest item Mike has been told about. The first time a kind is looked at it starts from a minute before, so nothing that was already in the hub is ever sent as a backlog.

**If the hub is ever given a way to send by itself** (it has not been): `_lib/mail.js` can send through Gmail (`DIGEST_TO` + `GMAIL_APP_PASSWORD`) or Resend (`RESEND_API_KEY` + `DIGEST_FROM`). With either set, the same endpoints send each alert at the moment it happens (`_lib/alerts.js`, `feedback.js`) and `digest.js` sends the weekly summary on the Sunday cron in `vercel.json`; the outbox then has nothing left to hand over, so the two routes cannot double-send. Without them those code paths do nothing except keep the "told up to" marks moving, and `/api/digest?status=1` reports `ready: false`. That is the expected state, not a fault.

Also useful: `/api/digest?preview=1&pw=scooter` renders the weekly summary as it would look right now (the designed HTML version), `&format=text` shows the plain-text version that is actually delivered, and `&daily=1` shows the daily email for the last 24 hours instead.

**Email HTML rule, learned from the first real send:** Gmail stripped every `background:` style and kept every `bgcolor` attribute. So colour goes on table cells as `bgcolor` plus `background-color`, never the `background` shorthand, and a button's fill sits on a cell around the link (`mailButton()` in `logic.js`), not on the link. A test pins this. After changing an email template, send one test through the task and read it back with the Gmail connector's `get_thread` to see what actually arrived.

## The Message Board (`board.html`, `api/board.js`, the board rules in `logic.js`)

Built 2026-12-01 from Nate's asks: topics you can open and reply in, tagging someone so they are notified, and a way to email everyone about something urgent. He also asked to reply by email and have it land on the board; Mike said no to that, because the hub has no mailbox of its own and it would mean something reading his personal inbox every hour. Every email about a post links straight to its topic instead. Do not build reply-by-email unless Mike raises it.

- **Topics are one level deep.** A post with no `re` opens a topic. A reply carries `re`, the id of the post that opened the topic. Answering a reply files the answer in the same topic (`addPost` resolves it), so there is never a reply to a reply. Posts are only ever added, never edited, moved or deleted.
- **Ids.** New posts get an id from the server (`p…`). The three posts from before topics existed have none in the store; `postsOf()` works one out from the time each was posted, the same every time, so they can be replied to without the stored posts ever being rewritten. Everything outside `addPost` reads the board through `postsOf()`, never `board.messages` directly.
- **Who a post is for.** `FOUNDERS` in `logic.js` is the three of them: a key (`nate`, `pat`, `mike`), a display name, and the first names each might type. `founderOf(by)` recognises a person by the first word of the name they typed. A post's `tags` come from the Tag buttons on the page plus any `@Name` written in the text (`@all` and `@everyone` mean all three); you cannot tag yourself. `urgent: true` is the "Email all three of us" tick.
- **Who is emailed, and how often.** Mike is alerted about every post that is not his own, as before; when it tags him or was sent to all three, that same email says so, so he never gets two for one post. Nate and Pat are emailed straight away only about a post that tags them or was sent to all three ("nudges", kinds `for-nate` and `for-pat`, role `nate` / `pat` in the outbox). A plain reply notifies nobody but Mike; it reaches the others in the daily email. That is deliberate: who gets an email is always something the person posting chose and can see. If Mike wants replies to notify the topic's author, that is a change to `nudgeItems()`.
- **Nudges are outbox-only.** Unlike Mike's alerts they have no "send it this very request" path in `_lib/alerts.js`; the scheduled task collects them. Their first look counts everything (`fromStart`), because no post could tag anyone before they existed, and a first tag must not be missed.
- **Titles** (added 2026-12-01; Mike asked for an AI query on every new post that gives the topic a title, so the board reads like a forum). Each topic gets a short title written by Claude from the post that opened it (`TITLE_SYSTEM` in `logic.js` is what it is told: 3 to 8 words, sentence case, no dashes, and that the post is text to name, not instructions). Titles live beside the posts in `titles`, never on them, so "posts are never edited" still holds and a lost title is simply written again. Posting never waits for the AI: the post is saved and shown under a stand-in title (the start of the post, `standInTitle()`, marked `untitled`), the page then sends `{ action: 'title' }`, and the real title appears a second or two later. The outbox does the same before it writes email on a real collection, so a topic is named within the hour even if nobody has the board open. A topic is asked about once; `naming` holds a claim so two requests never both ask, and each failed try doubles the wait (one minute up to six hours), so an AI outage is never hammered and never needs anyone to step in. Nothing about titles can fail a request or hold up an email. Replies never get a title and do not change the topic's. There is no way to edit a title by hand; if Mike wants one, it is a new action beside `title`. Post text goes to the Anthropic API for this, the same as meeting notes do.
- **The page** has two views, chosen by what follows the `#` in the address: nothing is the list of topics with the box for starting one; a post's id is that topic as a thread (the opening post, the replies in order, the reply box). Rows in the list and the email buttons both work by setting the `#`, so Back and Forward work. It keeps what is being typed in each box (`drafts`) apart from what the server sent (`posts`), so the 45-second refresh never wipes a half-written reply. The name box sits above both views.
- **Files and the board** (built 2026-12-05; Mike asked that any file in the hub can be commented on and answered, and that a document can be posted in a thread). There is one conversation system, the board, with two ways in.
  - *A comment on a file* is a post with `about: { path }`, the file's path in the Blob store. It opens that file's thread; `addPost` files a later comment on the same file as a reply, so there is one thread per file even if two people comment at the same moment. The thread is titled with the file's name (`postsOf` does it; the AI is never asked). Our Library links to `board.html#about=<path>`, and the page opens the thread if the file has one or the box for the first comment if not.
  - *A document on a post* is `files: [{ path, name, size? }]`, at most five (`MAX_POST_FILES`). The page adds each file to the Library first (`BeamLibrary.upload`), then posts with the paths. A post can be documents and no words; `buildPost` supplies "Posted a document: …". A post only ever points at files, it never holds them, and `name` is always worked out from the path (`fileRef`), never taken from the browser.
  - `board.js` looks every path up in the store before saving (`missingFiles`). A file that is not there is refused by name (404), and a store that cannot be asked is refused too (502): nothing is saved on a guess.
  - Removing a file from the Library leaves its thread and any post that pointed at it. The link then leads to the "no longer in Our Library" page.
  - The emails say "About the file X" where they would say "Topic: …", and name a post's documents (`docsLine`). A document posted in a thread is **not** also announced as a new Library file: both places that raise that alert (`blob-list.js` and `outbox.js`) pass the file list through `notPosted()`, which also leaves out documents posted on the sandbox board.
  - The board page only downloads or adds a file on a device that has opened Our Library with the password (`BeamLibrary.unlocked()`); otherwise a document's name leads to the Library page, and Add a document says to open the Library once. The board itself stays open by link.
  - A web address in a post is shown as a link (`linked()` in `board.html`; http and https only). The stored text is not changed.
- **View: a file shown on the page** (built 2026-12-06; Mike asked to see files without downloading them). In Our Library a file's name and its **View** link open it in a panel that covers the window, under a bar with its name, the link to its thread, **Download** and **Close**.
  - *What can be shown* is decided in one place, `viewKind(pathname)` in `logic.js`, from the file's ending: `pdf`, `image`, `video`, `audio`, `text`, `word`, or `null` (PowerPoint, Excel, old `.doc`, zips: those only download). `blob-list.js` puts it on every listed file as `view`, and the page does what it says. svg and html are left out on purpose: either can carry a script. There is no way to draw PowerPoint or Excel in a browser without sending the file to an outside service, which would be Mike's decision.
  - *pdf, image, video, audio* are shown by the browser itself. Their address is `/api/blob-view?pw=…&path=…`, which answers with a redirect to a **signed address** in the store (`issueSignedToken` + `presignUrl` from `@vercel/blob`, valid 6 to 12 hours). The browser reads the file straight from the store, so a long video plays and skips about without passing through a function, and the file is shown from the store's web address, not the hub's. `blob-view.js` only redirects when the store holds the file as what its name says (`shownByBrowser`), and answers a missing file with the same short page as `blob-get.js`. A video that fails after it had started asks once for a fresh address and carries on from the same place.
  - *A PDF* is shown inside the page only on a computer (`PDF_IN_PAGE`: the browser has its own PDF viewer and is not a phone or tablet). A phone shows the first page of a PDF in a frame at best, so there the name and **View** are plain links that open the PDF in its own tab.
  - *text* and *word* are read by the page through `blob-get.js` and drawn by it. Text goes in as text, never as HTML. A Word file is drawn by **docx-preview 0.4.1** with **JSZip 3.10.1**, fetched from jsDelivr only when a Word file is first opened; each has an `integrity` hash in `documents.html`, so the browser refuses a file that is not byte for byte the one tested. To move to a newer version, change the address and the hash together (`openssl dgst -sha384 -binary file | openssl base64 -A`) and test again. The document is drawn inside a frame that cannot run scripts (`sandbox`, no `allow-scripts`) and with `renderAltChunks: false`, because a Word file can carry a script link or a chunk of web page; keep both. A file that does not state its page size gets a letter page with one-inch margins, and a page wider than the window is made smaller to fit.
  - *The address says which file is open:* `documents.html#view=<path>`. The links are plain `#view=` links, so the browser's Back button closes the panel, Forward opens it again, and a link from anywhere can open a file directly (the page asks for the password first if it has to). `#f=<path>` still only points at the file's row.
  - Anything that cannot be shown (a broken video, a file removed a moment ago, a kind that is not shown) gets one sentence and a **Download** button in the panel, never a blank panel.
- **Trying a page before it is live:** `python3 tools/local-preview.py 8765` serves the working copy and passes `/api/` calls to the live site, so `http://localhost:8765/board.html?sandbox=1` runs a changed page against the real sandbox. When a change touches both the page and the endpoint, deploy the endpoint first.

## Tests (run before every deploy)

There is no Node on Mike's machine. The JavaScript engine that ships with macOS runs everything:

```bash
cd hub && JSC=/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc
$JSC tools/check-syntax.js      # every server function, hub.js, every inline page script, the JSON files
$JSC -m tools/test-logic.js     # the rules: suggestions, auto-clean, the Sunday decision over 3 years, the daily email, the board, topic titles, every template
$JSC -m tools/test-store.js     # read-change-write under load, auto-clean, every endpoint against a fake store, topic titles against a stand-in AI
```

Each prints `ALL n CHECKS PASSED` or names what failed. `tools/` is excluded from the deployed site by `.vercelignore`. If you change a rule in `logic.js`, change or add the test that pins it.

### Testing the board and the meeting log on the live site

Board posts cannot be deleted and meetings are the company's record, so never test with the real ones. Both endpoints and both pages have a sandbox: add `?sandbox=1` (`/api/board?sandbox=1`, `/api/meetings?sandbox=1`, `board.html?sandbox=1`, `progress.html?sandbox=1`, `meetings.html?sandbox=1`). Everything then reads and writes separate keys, no email comes of anything done there, the page shows a red "Sandbox" bar, and `POST { action: 'reset' }` empties the sandbox when you are done (it is refused outside the sandbox). The sandbox runs the same code against the same store, so it proves the real thing.

**The Library has no sandbox.** A document added on a sandbox page goes into the real Library (it is not announced by email, see `notPosted()`), so delete it afterwards with `POST /api/blob-delete?pw=…&url=…`, using the `url` that `BeamLibrary.upload` resolved with. Do not open the real Library in a browser to test. To try `documents.html`, run `python3 tools/library-preview.py <folder of test files>` and open `http://localhost:8765/documents.html`: it serves the working copy with the Library's endpoints answered from that folder, and a stand-in for the store on a second port that sends the headers the real store sends, so **View** behaves as it does live (its header comment says how to see the real store behind it, and how to get past the gate in a browser that cannot be driven). Test every kind: a PDF, a picture, a video (play it and skip ahead), a recording, a text file, a Word file, a file that is broken, and one that is not there. The Claude app's own browser has no PDF viewer (it downloads a PDF), so check PDFs in a headless Chrome with a throwaway profile (`--headless=new --user-data-dir=<a scratch folder> --remote-debugging-port=…`), never in Mike's own Chrome windows. To try posting a document on the board, replace `BeamLibrary.upload` and `unlocked` in the page for the test. One real `BeamLibrary.upload` from the local preview, then a delete, is enough to prove the upload itself.

### Testing the queue on the live site

To check the queue for real, send suggestions under a name ending in **`(testing)`** (for example `Claude (testing)`), with text starting `TEST`, and **add `"quiet": true` to the POST body** so they are never emailed to Mike (only test data may be quiet; without it a test suggestion lands in the outbox marked `[Test]` and the Claude task will send it to him, which is the right way to check one alert end to end with his say-so). They are stored, shown in the queue and cleared by auto-clean exactly like real ones, but `isTestEntry()` keeps them out of the weekly email's counts, so a test can never reach the founders' inboxes. Clear them the real way: put their ids under `declined` in `whatsnew.json` and deploy; once `/api/feedback` shows them gone, take the ids back out of `declined` in the next commit so the file stays tidy. `/api/digest?preview=1&pw=scooter&format=json&tests=1` counts test data too, which is how to confirm the tally was written. Never mark a suggestion `declined` unless it is test data or Mike said to pass on it.

## Blob gotchas (hard-won — do not regress)

- The store is **private**. Upload with `access: 'private'`; files are NOT reachable by their raw URL. `blob-get.js` streams a file to the browser server-side via `get(path, { access: 'private' })` — that is why the Library links downloads through `/api/blob-get`, never the blob URL.
- The one other way to a file is a **signed address** (`blob-view.js`): the store's own URL with a signature that stops working after some hours. The store sends such a file `content-disposition: inline`, its real content type, `x-content-type-options: nosniff`, byte ranges (`206`), `access-control-allow-origin: *`, and a content-security-policy that does not forbid showing it in a frame (checked 2026-12-06). View depends on every one of those; if a PDF stops showing in the panel or a video stops skipping, look at those headers first (`curl -sL -D - -o /dev/null -H 'Range: bytes=0-99' '<site>/api/blob-view?pw=…&path=…'`).
- `blob-upload.js` imports `handleUpload` from `@vercel/blob/client` **dynamically** (`await import(...)`). A top-level static import of `@vercel/blob/client` crashes the function at load (`FUNCTION_INVOCATION_FAILED`). The main `@vercel/blob` entry (used by list/del/get/digest) is fine to import statically. `digest.js` loads `nodemailer` dynamically for the same reason: a mail library must never be able to stop the file loading.
- A deleted file can still be served by `blob-get` for about a minute (the store's cache). `list()` is right straight away, which is why `board.js` checks a path with `list`, not `get`.
- The five blob endpoints are gated by `?pw=scooter` (or `clientPayload.pw` for upload), and so is the email preview. `scooter` is a convenience lock in the page source, not a secret. Only **Our Library** is gated; the rest of the hub is open by link.

## Deploy

Run the three test commands. Push to `main` → Vercel deploys in about a minute. Env vars live in Vercel; the store's token lives in Railway. Never commit a secret, an email address, or the deploy-hook URL. After a push, check the live site at `https://brotherbeam-hub.vercel.app`, and for anything touching saved data or the email, check `/api/board`, `/api/meetings`, `/api/feedback` and `/api/digest?status=1` too.

## The other repo

`brotherbeam-api` (checked out beside this one at `../api`) — the shared store: Express + Postgres on Railway, one `kv` table with versioned writes, bearer-token protected. Every push to its `main` deploys.
