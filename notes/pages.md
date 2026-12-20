# The pages (static HTML, no build step)

Each page is one self-contained file: inline `<style>` with the brand tokens, the shared nav bar, then the content. The seven live pages, grouped as they appear in the nav:

- `guide.html` — **Guide** (how to use the hub) · `index.html` — **Our Vision** (the company)
- `progress.html` — **Our RoadMap** (roadmap steps from `roadmap.json` and the read-only **Suggestions for the hub** queue) · `board.html` — **Message Board** (a forum: a list of AI-titled topics, each opening as its own thread with replies, tags, documents, and "Email all three of us"; its own tab since 2026-12-01, when Nate asked for one clear place to talk; see `notes/board.md`) · `documents.html` — **Our Library** (private file store; takes a file or a whole folder; every file has **View**, which shows it on the page with nothing downloaded, and a **Comment** link to its own thread on the board; see `notes/board-files.md`, `notes/library-view.md` and `notes/library-folders.md`) · `meetings.html` — **Meeting Minutes** (files a meeting from pasted notes or from a transcript file, which stays with the meeting; see `notes/meeting-document.md`)
- `build.html` — **How I built this** (plain-language explainer for the founders)

An eighth page is not in the nav: `real.html`, **Making Things Real** (what the founders still have to define, and each suggestion walked through a picture at a time). The way in is the **Making Things Real** button at the top right of every page, which `hub.js` adds to the bar on the line the name is on. It is not in any page's markup. See `notes/making-things-real.md`.

The Guide shows **How the hub works** (`how-the-hub-works.png`, added 2026-12-19 on Mike's word): one picture of using the hub, changing it, the tools underneath, the six set-up steps for Nate and Pat, and the wall around a tool for clients. It is drawn by `tools/hub-map.py`, which writes an `index.html`; a headless Chrome screenshot of that at 1700 x 2150, scale 2, is the picture. When how the hub works changes, change the script and render it again. Mike's rule for it: client answers never go in the hub, and a client tool is a separate thing (the hub is for the basics and for trying ideas on ourselves).

Nav is a light bar: the name on the left and three groups of links separated by `.divi` hairlines. A link is muted, and the page you are on is ink with an oxblood line under it. It is duplicated in each page's markup + `<style>`; change all eight together (the seven and `real.html`, which has the nav with no page marked).

**The brand (2026-12-19, chosen by Mike from three examples drawn after research into the best logos and identities).** The logo is the word **Beam** in a serif under one short oxblood bar (a beam in the structural sense). There is no symbol and no picture of light. Rules:

- *Three colours.* A warm off-white page (paper `#F7F4EE`), near-black text (ink `#17191C`), and one accent, oxblood `#6B1F2A`, used sparingly: the bar, links, the line under the current page. The main buttons are ink, not the accent. Supporting tokens: muted `#55585D`, faint `#6E7175` (dark enough to read: small grey text must stay at 4.5 to 1 on the paper), line `#E4DFD4`, hair `#ECE8DF`, soft `#F1EDE5`.
- *Colours with a job, not brand colours:* good `#2F6B55` (done, Pat), ochre `#94671C` (in progress, the suggestions queue, Mike), warn `#B3382C` (blocked, errors). In progress is ochre so that it cannot be taken for blocked beside the oxblood.
- *Two typefaces.* **Newsreader** (`--serif`) for the name and the headings (`h1`, and `h2` on the Vision); **Inter** (`--font`) for everything else. No third typeface, no weight under 400.
- *No glow, no gradients, no neon, light pages only.* Shadows are one faint line. Corners are 8px on cards and 4px on the main buttons.
- *The name is written "Beam",* never in capitals, and the bar goes above its first letter: `.bar .brand` in the nav, `h1::before` on the Vision, `mailTop()` in the emails, `favicon.svg` (a B under the bar).
- *Emails* use the same colours (`C` in `api/_lib/logic.js`) with Georgia for the name and the headline, because mail programs do not load the pages' typefaces.
- *Do not change it.* The research behind the choice (`reports/Best logos and branding principles.md` in the folder above the repo, on Mike's Mac) found that a brand earns trust by staying the same. A change to the logo, the three colours or the two typefaces is the founders' decision.

The picture on the Guide follows the brand too: the name's bar over its title, the two typefaces, and quiet tints for its six kinds of box (`COL` in `tools/hub-map.py`). On the Vision the bar is placed by making the `h1` only as wide as the word, so it stays over the B at every width. **Suggest a change** stays a dark strip on purpose (`notes/shared-files.md`).

Keep `noindex` on every page. Voice: plain complete sentences, first person plural.
