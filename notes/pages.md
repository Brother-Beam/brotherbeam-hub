# The pages (static HTML, no build step)

Each page is one self-contained file: inline `<style>` with the brand tokens, the shared nav bar, then the content. The seven live pages, grouped as they appear in the nav:

- `guide.html` — **Guide** (how to use the hub; **What's new** at the top) · `index.html` — **Our Vision** (the company)
- `progress.html` — **Our RoadMap** (roadmap steps from `roadmap.json` and the read-only **Suggestions for the hub** queue) · `board.html` — **Message Board** (a forum: a list of AI-titled topics, each opening as its own thread with replies, tags, documents, and "Email all three of us"; its own tab since 2026-12-01, when Nate asked for one clear place to talk; see `notes/board.md`) · `documents.html` — **Our Library** (private file store; takes a file or a whole folder; every file has **View**, which shows it on the page with nothing downloaded, and a **Comment** link to its own thread on the board; see `notes/board-files.md`, `notes/library-view.md` and `notes/library-folders.md`) · `meetings.html` — **Meeting Minutes** (files a meeting from pasted notes or from a transcript file, which stays with the meeting; see `notes/meeting-document.md`)
- `build.html` — **How I built this** (plain-language explainer for the founders)

Nav is three color-coded groups separated by `.divi` dividers, with neon hover/active glow (cyan `#2DE2E6`, hot pink `#FF2E88`, purple `#B14EFF`). It is duplicated in each page's markup + `<style>`; change all seven together.

Brand: font **Jost**. Tokens per page — paper `#F3F5F7`, ink `#141B22`, muted `#5A6775`, accent `#1F5EFF`, good `#0FA37F`, ochre `#B7791F`. Keep `noindex` on every page. Voice: plain complete sentences, first person plural.
