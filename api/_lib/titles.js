// Topic titles: asks Claude to name each topic on the Message Board that has no title yet,
// and stores what comes back. The rules (which topics, what a usable title is, how long to
// wait before trying again) are in logic.js; this file only asks and saves.
//
// A title is a convenience. Nothing here ever throws or fails a request: if the AI cannot
// be reached, the topic keeps showing the start of its post and is asked about again later.
// Needs ANTHROPIC_API_KEY, the same key the meeting-notes parser uses. Zero-dependency
// (global fetch), like api/parse-notes.js.
import { boardOf, needTitles, claimTitles, saveTitles, cleanTitle, TITLE_SYSTEM, titleAsk } from './logic.js';
import { kvUpdate } from './store.js';

const ASK_LIMIT_MS = 12000;   // one title is given this long, then given up on for now

export function titlesReady() { return !!(process.env.ANTHROPIC_API_KEY || ''); }

// One title for one topic-opening post. '' if anything at all goes wrong.
async function askTitle(post) {
  const ctl = (typeof AbortController === 'function') ? new AbortController() : null;
  const timer = ctl ? setTimeout(function () { ctl.abort(); }, ASK_LIMIT_MS) : null;
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY || '', 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: 'claude-opus-5-5',
        max_tokens: 400,
        output_config: { effort: 'low' },
        system: TITLE_SYSTEM,
        messages: [{ role: 'user', content: titleAsk(post) }],
      }),
      signal: ctl ? ctl.signal : undefined,
    });
    if (!r.ok) return '';
    const data = await r.json();
    if (!data || data.stop_reason === 'refusal') return '';
    const text = (data.content || []).filter(function (b) { return b && b.type === 'text'; }).map(function (b) { return b.text || ''; }).join('');
    return cleanTitle(text);
  } catch (e) {
    return '';
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// Names the topics on the board stored at `key` that are due a title, a few at a time.
// Returns { off: true } when there is no AI key, otherwise { asked, named, board }, where
// board is the board as it now stands (null if that is not known).
export async function nameTopics(key) {
  if (!titlesReady()) return { off: true, asked: 0, named: 0, board: null };
  try {
    // Note which topics are being named, so that two requests do not both ask about them.
    let picked = [];
    const claimed = await kvUpdate(key, function (v) {
      const b = boardOf(v);
      picked = needTitles(b, Date.now());
      return picked.length ? claimTitles(b, picked.map(function (p) { return p.id; }), new Date().toISOString()) : undefined;
    });
    if (!picked.length) return { asked: 0, named: 0, board: boardOf(claimed.value) };

    const got = await Promise.all(picked.map(askTitle));
    const found = {};
    let named = 0;
    picked.forEach(function (p, i) { if (got[i]) { found[p.id] = got[i]; named++; } });
    if (!named) return { asked: picked.length, named: 0, board: boardOf(claimed.value) };

    const saved = await kvUpdate(key, function (v) {
      const next = saveTitles(boardOf(v), found, new Date().toISOString());
      return next === null ? undefined : next;
    });
    return { asked: picked.length, named: named, board: boardOf(saved.value) };
  } catch (e) {
    return { asked: 0, named: 0, board: null, error: String((e && e.message) || e) };
  }
}
