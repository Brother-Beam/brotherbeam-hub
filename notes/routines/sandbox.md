# Testing the board and the meeting log on the live site

Board posts cannot be deleted and meetings are the company's record, so never test with the real ones. Both endpoints and both pages have a sandbox: add `?sandbox=1` (`/api/board?sandbox=1`, `/api/meetings?sandbox=1`, `board.html?sandbox=1`, `progress.html?sandbox=1`, `meetings.html?sandbox=1`). Everything then reads and writes separate keys, no email comes of anything done there, the page shows a red "Sandbox" bar, and `POST { action: 'reset' }` empties the sandbox when you are done (it is refused outside the sandbox). The sandbox runs the same code against the same store, so it proves the real thing.

**Trying a page before it is live:** `python3 tools/local-preview.py 8765` serves the working copy and passes `/api/` calls to the live site, so `http://localhost:8765/board.html?sandbox=1` runs a changed page against the real sandbox. When a change touches both the page and the endpoint, deploy the endpoint first.

The Library has no sandbox: `notes/routines/test-the-library.md`.
