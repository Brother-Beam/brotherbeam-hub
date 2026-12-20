# The suggestion loop (read this before changing anything)

This is the hub's change process. Follow it every time; it is what keeps the queue clean without anyone tidying it.

1. A founder sends a suggestion from the box at the bottom of any page. It is stored in the queue and shown on Our RoadMap. (Founders also ask for things in board posts; treat those the same way, without a `resolves` id.)
2. Mike asks for it to be built (or says to pass on it). List what is open, with ids:
   ```bash
   curl -s https://brotherbeam-hub.vercel.app/api/feedback
   ```
3. **If you build it:** in the *same commit* as the change, add an entry to the top of `entries` in `whatsnew.json`:
   ```json
   { "id": "short-slug", "at": "2026-12-01T18:00:00Z", "title": "What it is", "what": "One or two plain sentences on what it does.", "suggestedBy": "Nate", "builtBy": "Mike", "resolves": ["f…the suggestion id…"] }
   ```
   `at` must be the current time in UTC, **not in the future** (the weekly email skips future-dated entries). `resolves` may hold several ids. Leave `suggestedBy` empty if nobody asked. `builtBy` is the first name of the founder whose Claude made the change, and every entry must have it (the tests refuse one without). The list then reads "Suggested by Nate, changed by Mike", or "Changed by Nate" when the same founder asked and built.
   **What's new is the record of what we changed and who changed it** (Mike, 2026-12-19). So an entry is owed for any change a founder would notice on the hub, a line of wording on a page included, not only for a new feature. A founder should never have to post on the board to say what they changed.
4. **If the answer is no:** add the suggestion's id to the `declined` list in `whatsnew.json`. Nothing else.
   **If it was a message for the others and not a change to the hub** (two of Pat's were, sent while the box still looked like a post box): only on Mike's say-so, post it on the board under the sender's name exactly as written, with a last line saying it was moved (`[Moved here from Suggest a change, where Pat sent it on Dec 3.]`); as a comment on the file if it is about a Library file. Rehearse the post on the sandbox first. Then add its id to the `moved` list in `whatsnew.json`. It clears like the others, and the emails say "moved to the Message Board" where a declined one would say "passed on".
5. Deploy. That is the whole clean-up. The moment the deploy is live, `/api/feedback` sees the id in the shipped `whatsnew.json` and deletes that suggestion from the queue; the entry appears under What's new (the button in the bottom corner of every page, with a count of what that device has not seen), and it goes in that day's daily email and the next Sunday email.

**Never** build a suggestion without adding its id to `resolves`, and never tell Mike a suggestion is handled without doing step 3 or 4. There is no remove button and there must not be one: Mike explicitly does not want clean-up to depend on someone remembering to click. Ids listed in `whatsnew.json` that are already gone from the queue are harmless; leave them.

Every new feature gets a `whatsnew.json` entry even when nobody suggested it. Write `what` for a non-technical founder: what it does for them, not how it works.

When a change adds or alters an email, say so in `whatsnew.json` like any other feature. The emails were first announced there on 2026-11-26, after a real test alert had gone through the Claude task and been read back from Mike's mailbox.
