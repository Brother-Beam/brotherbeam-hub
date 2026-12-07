// One stored value, shown on two pages: each roadmap step's status (Our RoadMap) and the
// Message Board's posts.
//
//   GET  /api/board                                       -> { items, messages, people, updatedAt }
//   POST /api/board { action: 'post', by, text, re?, about?, files?, folders?, tags?, urgent? }  -> { ok, board, post }
//        re      the id of the post being answered: the new post is filed in that topic
//        about   { path }: the file in Our Library this is a comment on. It opens that file's
//                thread, or joins it if the file already has one (one thread per file)
//        files   [{ path, size? }]: documents posted with it. Each is a file in the Library:
//                one the page added just before posting, or one that was there already.
//                With documents, text may be left empty
//        folders ['Folder name']: Library folders the post links. Names only
//        tags    who it is for, e.g. ['nate']: that person gets an email about it
//        urgent  true to email all three of us about it
//   POST /api/board { action: 'status', id, status, by }  -> { ok, board }
//   POST /api/board { action: 'title' }                   -> { ok, named, off, board }
//        asks the AI to name the topics that have no title yet (a few per call)
//
// messages is every post with its id; a reply carries re, the id of the post that opened
// its topic. Every topic carries a title: the one the AI wrote for it, or, until that
// exists, the start of the post, marked untitled. people is the three of us, for the page's
// Tag buttons. naming says whether asking for titles will do anything (an AI key is set).
//
// Titles. Posting never waits for the AI. The page shows the stand-in title at once and
// sends { action: 'title' } behind the scenes; the outbox does the same before it writes
// email. Either way a title is stored once and never asked for again (_lib/titles.js).
//
// The page never sends the whole board back. It sends one small action, and that action
// is applied to whatever is stored right then through a versioned read-change-write, so
// two people posting or changing statuses at the same moment both land. Posts can only
// be added; a status change touches one step and nothing else.
//
// Files. A post only ever points at files in Our Library (the private Blob store), by
// their storage path, and at folders there by name. Before a post that points at any is
// saved, each is looked up in the store: a file or folder that is not there is refused out
// loud (404, with gone: { files } or gone: { folders } saying which, so the page can take
// exactly those off the post), and so is a store that cannot be reached. The Library page
// counts a file's comments, and links to them, from GET.
//
// Email. Mike is told about every post that is not his own. A post that tags Nate or Pat,
// or is sent to all three, is also put in the outbox for them (api/outbox.js); nothing
// here needs to do anything for that, because the outbox reads the posts themselves.
//
// Sandbox. Add ?sandbox=1 and everything reads and writes a separate key
// (beam-progress-sandbox) instead of the real one. That is how this gets tested on the
// live site without leaving a trace on the founders' board. In the sandbox only, the
// action 'reset' empties it again.
import { list } from '@vercel/blob';
import { bodyOf, boardOf, pagePosts, people, buildPost, addPost, postPaths, missingFiles, missingFolders, baseName, buildStatus, setStatus, stepIds, fits, activityItems, roadmapTitles } from './_lib/logic.js';
import { kvGet, kvUpdate, loadSiteJson, storeReady } from './_lib/store.js';
import { alertActivity, alertState } from './_lib/alerts.js';
import { nameTopics, titlesReady } from './_lib/titles.js';

export const config = { maxDuration: 30 };

// Roadmap step titles, for the status alert. Read only if an email is actually going out.
async function titles() { return { titles: roadmapTitles((await loadSiteJson('roadmap.json')).data) }; }
// What a page is shown: the statuses, and every post with its id, its topic and (for the
// post that opens a topic) its title.
function view(b) { return { items: b.items, messages: pagePosts(b) }; }

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!storeReady()) { res.status(503).json({ error: 'The shared store is not set up (HUB_API_BASE and HUB_API_TOKEN on Vercel).' }); return; }
  const sandbox = !!(req.query && req.query.sandbox === '1');
  const key = sandbox ? 'beam-progress-sandbox' : 'beam-progress';
  try {
    if (req.method === 'GET') {
      const got = await Promise.all([kvGet(key), sandbox ? null : alertState()]);
      const cur = got[0];
      const b = boardOf(cur.value);
      // Catch up on any alert that did not go out when its post or status change was made.
      if (!sandbox) {
        await alertActivity('posts', activityItems.posts(b), null, got[1]);
        await alertActivity('statuses', activityItems.statuses(b), titles, got[1]);
      }
      res.status(200).json({ items: b.items, messages: pagePosts(b), people: people(), naming: titlesReady(), updatedAt: cur.updatedAt, sandbox: sandbox });
      return;
    }
    if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); res.status(405).json({ error: 'GET or POST' }); return; }

    const body = bodyOf(req.body);
    const now = Date.now();

    if (body.action === 'post') {
      const made = buildPost(body, now);
      if (!made.ok) { res.status(made.status).json({ error: made.error }); return; }
      const paths = postPaths(made.post);
      if (paths.length) {
        const gone = await missingFiles(paths, list);
        if (gone === null) { res.status(502).json({ error: 'Could not reach Our Library to check the file, so this was not posted. Try again in a moment.' }); return; }
        if (gone.length) { res.status(404).json({ error: '“' + baseName(gone[0]) + '” is not in Our Library any more, so this was not posted.', gone: { files: gone } }); return; }
      }
      const dirs = made.post.folders || [];
      if (dirs.length) {
        const gone = await missingFolders(dirs, list);
        if (gone === null) { res.status(502).json({ error: 'Could not reach Our Library to check the folder, so this was not posted. Try again in a moment.' }); return; }
        if (gone.length) { res.status(404).json({ error: 'The folder “' + gone[0] + '” is not in Our Library any more, so this was not posted.', gone: { folders: gone } }); return; }
      }
      let out = {};
      const saved = await kvUpdate(key, function (v) { out = addPost(boardOf(v), made.post, now); return out.board; });
      if (out.missing) { res.status(404).json({ error: 'The post you are replying to is not on the board. Reload the page and try again.' }); return; }
      if (out.full) { res.status(409).json({ error: 'The board is full, so this was not posted. Tell Mike so he can make room.' }); return; }
      const board = boardOf(saved.value);
      // Saved. Now tell Mike (never from the sandbox, and never about his own posts).
      if (!sandbox && !out.duplicate) await alertActivity('posts', activityItems.posts(board));
      const shown = view(board);
      const mine = out.duplicate || out.post;
      res.status(out.duplicate ? 200 : 201).json({ ok: true, duplicate: !!out.duplicate, board: shown, post: shown.messages.find(function (p) { return p.id === mine.id; }) || null });
      return;
    }

    if (body.action === 'status') {
      const roadmap = await loadSiteJson('roadmap.json');
      if (!roadmap.data) { res.status(503).json({ error: 'Could not read the roadmap just now. Try again in a moment.' }); return; }
      const made = buildStatus(body, stepIds(roadmap.data), now);
      if (!made.ok) { res.status(made.status).json({ error: made.error }); return; }
      let full = false;
      const saved = await kvUpdate(key, function (v) {
        const next = setStatus(boardOf(v), made.id, made.entry);
        full = !fits(next);
        return full ? undefined : next;
      });
      if (full) { res.status(409).json({ error: 'The board is full, so this was not saved. Tell Mike so he can make room.' }); return; }
      const board = boardOf(saved.value);
      if (!sandbox) await alertActivity('statuses', activityItems.statuses(board), { titles: roadmapTitles(roadmap.data) });
      res.status(200).json({ ok: true, board: view(board) });
      return;
    }

    if (body.action === 'title') {
      // Never an error: if no title could be written, the board comes back as it is.
      const out = await nameTopics(key);
      const board = out.board || boardOf((await kvGet(key)).value);
      res.status(200).json({ ok: true, named: out.named || 0, off: !!out.off, board: view(board) });
      return;
    }

    if (body.action === 'reset' && sandbox) {
      await kvUpdate(key, function () { return { items: {}, messages: [] }; });
      res.status(200).json({ ok: true, board: { items: {}, messages: [] } });
      return;
    }

    res.status(400).json({ error: 'Unknown action.' });
  } catch (e) {
    res.status(502).json({ error: 'Could not reach the shared store, so nothing was saved. Try again in a moment.', detail: String((e && e.message) || e) });
  }
}
