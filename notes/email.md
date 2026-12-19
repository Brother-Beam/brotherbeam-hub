# Email: written by the hub, delivered by Claude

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

How "news" is tracked: suggestions carry private marks (`mailed`, `mailClaim`) in `beam-feedback`; everything else uses one small value, `beam-alert-state`, holding per kind the time of the newest item Mike has been told about. The first time a kind is looked at it starts from a minute before, so nothing that was already in the hub is ever sent as a backlog.

The emails to Nate and Pat about a post that tags them are the exception to that first look: `notes/board.md`.

How it is collected and sent, the previews and the template rule: `notes/email-delivery.md`.
