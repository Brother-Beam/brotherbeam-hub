# Index

One line per note: file | what is in it | open it when. Paths start at the top folder of the repo.

- notes/suggestion-loop.md | the suggestions queue, `whatsnew.json` entries, `resolves`, `declined`, `moved` | before any change to the hub, and whenever a suggestion is built, passed on or moved
- notes/pages.md | the pages, the nav, the brand: the logo, the three colours, the two typefaces | adding or restyling a page, or changing the nav
- notes/writing.md | Nate's writing standard, and the wording that is the founders' to decide | writing anything a founder will read: page copy, `whatsnew.json`, an email
- notes/shared-files.md | `hub.js` (Suggest a change, What's new, Making Things Real, `BeamLibrary`), `whatsnew.json`, `real.json`, `roadmap.json` | touching one of those four files, or adding something every page needs
- notes/making-things-real.md | the Making Things Real list, `real.json`, `real.html`, why a suggestion's pictures are in Our Library | adding something to define or a founder's suggestion, or changing how one is walked through
- notes/backend.md | every endpoint in `api/` and what it takes, the `_lib` files, the one-small-action rule | adding or changing an endpoint, or finding where a rule lives
- notes/store.md | the store's keys and their shapes, `kvUpdate`, the 200 KB limit, `localStorage`, the other repo | reading or writing saved data
- notes/email.md | who is emailed what and when, the daily email, no password at Vercel, how news is tracked | changing who gets an email, or when
- notes/email-delivery.md | the outbox, the `beam-hub-email` task on Mike's Mac, previews, the Gmail HTML rule | email is missing or doubled, a template changes, or you need to see what is waiting
- notes/board.md | topics, replies, ids, tags, "Email all three of us", nudges, the board page | changing the Message Board, or who a post notifies
- notes/board-titles.md | the titles the AI gives topics | touching titles or `api/_lib/titles.js`
- notes/board-files.md | a comment on a file, documents on a post, Link from the Library, linked folders | a post that carries or points at a file or a folder
- notes/library-view.md | View: a pdf, picture, video, recording, text or Word file shown on the page | changing how a Library file is shown
- notes/library-folders.md | folders in Our Library, folder names, adding a folder | anything about folders
- notes/meeting-document.md | the transcript or file kept with a meeting, and what the minutes may say | changing Meeting Minutes or `api/parse-notes.js`
- notes/blob.md | the private file store: signed addresses, dynamic imports, the `?pw=` gate | touching any `api/blob-*.js`, or a file will not download or show
- notes/routines/test.md | the test commands | before every push
- notes/routines/sandbox.md | `?sandbox=1` and the local preview | trying the board, the roadmap or meetings without touching real data
- notes/routines/test-the-library.md | the Library has no sandbox: the stand-in, headless Chrome, real test files | trying anything that adds, shows or links a Library file
- notes/routines/test-the-queue.md | test suggestions, `"quiet": true`, clearing them | checking the suggestions queue for real
- notes/routines/ship.md | the push to `main`, what to check afterwards, the Tests check and the protection on `main` | deploying, or a push or merge is refused
- notes/routines/cloud-session.md | Nate's and Pat's way in: a branch, a pull request, the Node tests, what a cloud machine cannot reach | you are not on Mike's Mac
- notes/routines/save.md | where a new fact goes, and how this index is kept true | you learned something the next session needs
- notes/state.md | what is in flight or waiting on someone | the start and the end of every session
