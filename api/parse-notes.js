// Files a meeting from its notes: turns pasted notes, or the words of a transcript the page
// read out of a file, into a consistent record (a summary, decisions made, and action items
// with owners) via the Anthropic API. What Claude is told is NOTES_SYSTEM in _lib/logic.js.
// Plain fetch, no SDK, to keep the Vercel build simple. Needs ANTHROPIC_API_KEY in the
// environment. Open (no password): it is sent words and returns words, and saves nothing.

import { NOTES_SYSTEM } from './_lib/logic.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') { res.status(405).json({ error: 'POST only' }); return; }
  const key = process.env.ANTHROPIC_API_KEY || '';
  if (!key) { res.status(503).json({ error: 'parser not configured: set ANTHROPIC_API_KEY on Vercel' }); return; }
  const body = (req.body && typeof req.body === 'object') ? req.body : (function () { try { return JSON.parse(req.body || '{}'); } catch (e) { return {}; } })();
  const notes = String(body.notes || '').trim();
  if (!notes) { res.status(400).json({ error: 'no notes' }); return; }
  if (notes.length > 120000) { res.status(413).json({ error: 'notes too long; trim them a little' }); return; }

  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: 'claude-opus-5-5',
        max_tokens: 2000,
        output_config: { effort: 'low' },
        system: NOTES_SYSTEM,
        messages: [{ role: 'user', content: notes }],
      }),
    });
    if (!r.ok) {
      const t = await r.text();
      res.status(502).json({ error: 'the parser could not be reached', detail: String(t).slice(0, 300) });
      return;
    }
    const data = await r.json();
    if (data.stop_reason === 'refusal') { res.status(422).json({ error: 'the parser declined these notes' }); return; }
    const text = (data.content || []).filter(function (b) { return b && b.type === 'text'; }).map(function (b) { return b.text || ''; }).join('').trim();
    let parsed = null;
    try { parsed = JSON.parse(text); } catch (e) {
      const m = text.match(/\{[\s\S]*\}/);
      if (m) { try { parsed = JSON.parse(m[0]); } catch (e2) {} }
    }
    if (!parsed || typeof parsed !== 'object') { res.status(502).json({ error: 'could not read the parsed result' }); return; }

    const okOwner = { nate: 'Nate', pat: 'Pat', mike: 'Mike', all: 'All', unassigned: 'Unassigned' };
    const out = {
      title: String(parsed.title || 'Meeting').slice(0, 120),
      discussed: String(parsed.discussed || ''),
      decisions: Array.isArray(parsed.decisions) ? parsed.decisions.map(String).filter(Boolean).slice(0, 40) : [],
      actionItems: Array.isArray(parsed.actionItems) ? parsed.actionItems.map(function (a) {
        a = a || {};
        var owner = okOwner[String(a.owner || '').trim().toLowerCase()] || (a.owner ? String(a.owner) : 'Unassigned');
        return { item: String(a.item || a.text || '').trim(), owner: owner };
      }).filter(function (a) { return a.item; }).slice(0, 60) : [],
    };
    res.status(200).json(out);
  } catch (e) {
    res.status(502).json({ error: 'parser unreachable', detail: String((e && e.message) || e) });
  }
}
