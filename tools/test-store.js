// Tests for api/_lib/store.js: the read-change-write that protects the suggestions queue,
// and auto-clean. Runs against a fake copy of the store that behaves like the real one
// (versions, and 409 when the version you read is stale), so no server or network is used.
//
//   cd hub && /System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc -m tools/test-store.js
//
// store.js imports Node's fs and path, which this engine does not have, so the test loads
// its source with those two lines swapped for stand-ins. Everything else is the real code.
import * as L from '../api/_lib/logic.js';

let pass = 0, fail = 0;
function ok(cond, name, detail) {
  if (cond) { pass++; print('  ok    ' + name); }
  else { fail++; print('  FAIL  ' + name + (detail !== undefined ? '   -> ' + JSON.stringify(detail) : '')); }
}
function eq(a, b, name) { ok(JSON.stringify(a) === JSON.stringify(b), name, { got: a, want: b }); }
function group(t) { print('\n' + t); }

// ---- a fake store with the real contract -------------------------------------------
const db = {};                       // key -> { value, version }
let reads = 0, writes = 0, conflicts = 0;
let failNextWrites = 0;              // make the next N writes hit a 409, as if someone else wrote first
let brokenKey = '';                  // reads and writes of this key fail, as if the store had a problem with it
let files = {};                      // what "the deploy" has on disk
let siteUp = true;
const tick = () => new Promise((r) => setTimeout(r, Math.floor(Math.random() * 4)));
function res(status, body) { return { ok: status >= 200 && status < 300, status: status, json: async () => body, text: async () => JSON.stringify(body) }; }

globalThis.process = { env: { HUB_API_BASE: 'https://store.test', HUB_API_TOKEN: 't' }, cwd: () => '/app' };
globalThis.__fs = { readFileSync: (p) => { const n = p.replace('/app/', ''); if (!(n in files)) throw new Error('ENOENT'); return files[n]; } };
globalThis.__path = { join: (a, b) => a + '/' + b };
globalThis.fetch = async function (url, opts) {
  await tick();
  if (url.indexOf('https://store.test/api/kv/') === 0) {
    const key = url.split('/api/kv/')[1];
    if (key === brokenKey) return res(500, { error: 'boom' });
    const row = db[key] || { value: null, version: 0 };
    if (!opts || !opts.method || opts.method === 'GET') { reads++; return res(200, { key: key, value: JSON.parse(JSON.stringify(row.value)), version: row.version }); }
    const body = JSON.parse(opts.body);
    if (failNextWrites > 0) { failNextWrites--; conflicts++; db[key] = { value: row.value, version: row.version + 1 }; return res(409, { error: 'version conflict' }); }
    if (body.if_version !== row.version) { conflicts++; return res(409, { error: 'version conflict', version: row.version }); }
    writes++;
    db[key] = { value: JSON.parse(JSON.stringify(body.value)), version: row.version + 1 };
    return res(200, { key: key, value: body.value, version: row.version + 1 });
  }
  if (url.indexOf(L.SITE + '/') === 0) {
    const n = url.slice(L.SITE.length + 1).split('?')[0];
    if (!siteUp || !(n in files)) return res(404, {});
    return res(200, JSON.parse(files[n]));
  }
  // The AI that names topics. Each test sets ai.reply to decide what it says back.
  if (url === 'https://api.anthropic.com/v1/messages') {
    const ai = globalThis.__ai, body = JSON.parse(opts.body);
    ai.calls.push({ key: opts.headers['x-api-key'], model: body.model, system: body.system, asked: body.messages[0].content });
    const out = ai.reply(body);
    if (out === 'down') throw new Error('network down');
    return res(out.status, out.body);
  }
  throw new Error('unexpected fetch ' + url);
};
const says = (text) => ({ status: 200, body: { stop_reason: 'end_turn', content: [{ type: 'text', text: text }] } });
globalThis.__ai = { calls: [], reply: () => says('A title') };

// ---- load the real store.js with fs/path stand-ins ----------------------------------
// Run from the repo root. The two throwaway copies it writes are git-ignored.
const src = readFile('api/_lib/store.js')
  .replace("import fs from 'node:fs';", 'const fs = globalThis.__fs;')
  .replace("import path from 'node:path';", 'const path = globalThis.__path;')
  .replace("from './logic.js'", "from '../api/_lib/logic.js'");
ok(src.indexOf('node:') < 0, 'test harness: store.js loaded with stand-ins for fs and path');
writeFile('tools/.store-under-test.mjs', src);
writeFile('tools/.store-under-test-2.mjs', src);
const S = await import('./.store-under-test.mjs');

const append = (key, item) => S.kvUpdate(key, (v) => ({ feedback: L.listOf(v).concat([item]) }));

group('Read-change-write');
{
  await append('q1', { id: 'a' });
  eq(db.q1, { value: { feedback: [{ id: 'a' }] }, version: 1 }, 'a first write creates the key at version 1');
  await append('q1', { id: 'b' });
  eq([db.q1.value.feedback.length, db.q1.version], [2, 2], 'a second write adds to it and bumps the version');
  const w = writes;
  const r = await S.kvUpdate('q1', () => undefined);
  ok(r.changed === false && writes === w, 'returning undefined writes nothing at all');

  failNextWrites = 3;
  await append('q1', { id: 'c' });
  eq(db.q1.value.feedback.map((f) => f.id), ['a', 'b', 'c'], 'if someone else writes first (3 times in a row), it re-reads and still lands');

  failNextWrites = 99;
  let threw = '';
  try { await append('q1', { id: 'never' }); } catch (e) { threw = String(e.message); }
  failNextWrites = 0;
  ok(/too busy/.test(threw), 'if it can never get a clean write it gives up with a clear error', threw);
  ok(db.q1.value.feedback.every((f) => f.id !== 'never'), 'and nothing half-written is left behind');
}

group('Many people at the same moment');
{
  // Control: the old way (read the list, add to it, write it all back with no version check).
  db.naive = { value: { feedback: [] }, version: 0 };
  const naive = async (i) => {
    const r = await (await fetch('https://store.test/api/kv/naive')).json();
    await tick();
    const next = { feedback: r.value.feedback.concat([{ id: 'n' + i }]) };
    db.naive = { value: next, version: db.naive.version + 1 };   // unconditional write: last one wins
  };
  await Promise.all(Array.from({ length: 30 }, (_, i) => naive(i)));
  const kept = db.naive.value.feedback.length;
  ok(kept < 30, 'control: the old unprotected way LOSES suggestions under the same load (kept ' + kept + ' of 30)');

  const before = conflicts;
  await Promise.all(Array.from({ length: 30 }, (_, i) => append('q2', { id: 's' + i })));
  const got = db.q2.value.feedback.map((f) => f.id).sort();
  eq(got.length, 30, 'the new way: 30 suggestions sent at the same instant, all 30 are saved');
  eq(new Set(got).size, 30, 'with no duplicates');
  ok(conflicts > before, 'and it really was contended (' + (conflicts - before) + ' collisions caught and retried)');
  eq(db.q2.version, 30, 'exactly 30 writes went through, one per suggestion');
}

group('The real add-a-suggestion path, under load');
{
  const send = async (i) => {
    const now = Date.now();
    const made = L.buildSuggestion({ text: 'idea ' + i, by: 'P' + (i % 3), page: 'guide' }, now);
    let outcome = {};
    await S.kvUpdate('beam-feedback', (v) => { outcome = L.addSuggestion(L.listOf(v), made.entry, now); return outcome.list ? { feedback: outcome.list } : undefined; });
    return outcome;
  };
  const outs = await Promise.all(Array.from({ length: 25 }, (_, i) => send(i)));
  eq(L.listOf(db['beam-feedback'].value).length, 25, '25 people submitting at once: all 25 are in the queue');
  ok(outs.every((o) => o.list), 'every one of them was told it was saved');
  const dupOut = await send(7);
  ok(dupOut.duplicate && L.listOf(db['beam-feedback'].value).length === 25, 'a double-click on Send does not create a second copy');
}

group('Auto-clean');
{
  const q = L.listOf(db['beam-feedback'].value);
  const builtId = q[0].id, declinedId = q[1].id, secret = q[0].text;
  files = { 'whatsnew.json': JSON.stringify({ entries: [{ id: 'x', at: new Date().toISOString(), title: 'Shipped it', what: 'w', resolves: [builtId] }], declined: [declinedId] }) };

  let r = await S.reconcileSuggestions();
  eq(r.removed.map((f) => f.id).sort(), [builtId, declinedId].sort(), 'the built one and the declined one are cleared');
  eq(r.open.length, 23, 'the other 23 are still open');
  eq(L.listOf(db['beam-feedback'].value).length, 23, 'and they are really gone from the store, not just hidden');
  eq(r.changelogSource, 'file', 'it read the changelog that shipped with the deploy');
  const log = db['beam-feedback-closed'].value.closed;
  eq(log.map((x) => x.outcome).sort(), ['built', 'declined'], 'the tally records one built and one passed on');
  ok(JSON.stringify(db['beam-feedback-closed']).indexOf(secret) < 0, 'the cleared suggestion\'s words are not kept anywhere');

  const w = writes;
  r = await S.reconcileSuggestions();
  ok(r.removed.length === 0 && writes === w && db['beam-feedback-closed'].value.closed.length === 2, 'running it again changes nothing and writes nothing');

  // Someone adds a suggestion at the same moment auto-clean runs: it must survive.
  const third = L.listOf(db['beam-feedback'].value)[0].id;
  files['whatsnew.json'] = JSON.stringify({ entries: [], declined: [builtId, declinedId, third] });
  const late = L.buildSuggestion({ text: 'sent during the clean-up', by: 'Nate' }, Date.now()).entry;
  await Promise.all([S.reconcileSuggestions(), S.kvUpdate('beam-feedback', (v) => ({ feedback: L.listOf(v).concat([late]) })), S.reconcileSuggestions()]);
  const after = L.listOf(db['beam-feedback'].value).map((f) => f.id);
  ok(after.indexOf(late.id) >= 0, 'a suggestion sent while auto-clean is running is not lost');
  ok(after.indexOf(third) < 0 && after.length === 23, 'and the finished one is still cleared (exactly once)');
  eq(db['beam-feedback-closed'].value.closed.filter((x) => x.id === third).length, 1, 'two clean-ups at once tally it once, not twice');

  // A note that was really a message for the others: listed under "moved", it is cleared
  // like a finished one and tallied as moved.
  const stray = L.buildSuggestion({ text: '@Mike a message for the others, not a change to the hub', by: 'Pat' }, Date.now()).entry;
  await S.kvUpdate('beam-feedback', (v) => ({ feedback: L.listOf(v).concat([stray]) }));
  files['whatsnew.json'] = JSON.stringify({ entries: [], declined: [builtId, declinedId, third], moved: [stray.id] });
  r = await S.reconcileSuggestions();
  ok(r.removed.length === 1 && r.removed[0].id === stray.id && L.listOf(db['beam-feedback'].value).length === 23, 'a note listed under "moved" is cleared from the queue');
  eq(db['beam-feedback-closed'].value.closed.filter((x) => x.id === stray.id).map((x) => x.outcome), ['moved'], 'and the tally says moved, not passed on');
  ok(JSON.stringify(db['beam-feedback-closed']).indexOf('a message for the others') < 0, 'its words are not kept in the tally either');

  // The changelog cannot be read: do nothing rather than guess.
  const n = L.listOf(db['beam-feedback'].value).length;
  files = {}; siteUp = false;
  r = await S.reconcileSuggestions();
  ok(r.removed.length === 0 && r.open.length === n && r.changelog === null && r.changelogSource === 'none', 'if the changelog cannot be read, nothing is removed');

  // Not on disk but reachable on the site: use that.
  siteUp = true;
  files = { 'whatsnew.json': JSON.stringify({ entries: [], declined: [late.id] }) };
  globalThis.__fs = { readFileSync: () => { throw new Error('ENOENT'); } };
  const S2 = await import('./.store-under-test-2.mjs');   // a fresh copy, loaded after fs was swapped
  r = await S2.reconcileSuggestions();
  ok(r.changelogSource === 'site' && r.removed.length === 1 && r.removed[0].id === late.id, 'if the file is not bundled, it falls back to the public copy and still cleans');
}

// ---- the real endpoints, run against the fake store ---------------------------------
// Loads api/<name>.js with its two imports pointed at the copies above, and calls it the
// way Vercel would: handler(req, res).
async function loadHandler(name) {
  const s = readFile('api/' + name + '.js')
    .replace("from './_lib/logic.js'", "from '../api/_lib/logic.js'")
    .replace("from './_lib/store.js'", "from './.store-under-test.mjs'")
    .replace("from './_lib/mail.js'", "from './.mail-under-test.mjs'")
    .replace("from './_lib/alerts.js'", "from './.alerts-under-test.mjs'")
    .replace("from './_lib/week.js'", "from './.week-under-test.mjs'")
    .replace("from './_lib/titles.js'", "from './.titles-under-test.mjs'")
    .replace("from '@vercel/blob'", "from './.blob-under-test.mjs'");
  writeFile('tools/.' + name + '-under-test.mjs', s);
  return (await import('./.' + name + '-under-test.mjs')).default;
}
function hit(handler, method, body, query, headers) {
  const res = { code: 0, body: null, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(o) { this.body = o; return this; }, send(o) { this.body = o; return this; } };
  return handler({ method: method, body: body, query: query || {}, headers: headers || {} }, res).then(() => res);
}

// Stand-ins for the two things the endpoints reach outside for: the mailbox and the file
// store. The mailbox records what would have been sent and can be told to fail. Email
// starts switched off, as it is on the live site until a sender is set up.
writeFile('tools/.mail-under-test.mjs', [
  'export function mailReady() { return globalThis.__mail.ready; }',
  'export function adminAddress() { return "mike@hub.test"; }',
  'export async function sendMail(to, subject, html, text) { return globalThis.__mail.send(to, subject, html, text); }',
  'export async function sendWithin(to, subject, html, text) { return globalThis.__mail.send(to, subject, html, text); }',
].join('\n') + '\n');
writeFile('tools/.blob-under-test.mjs', 'export async function list(o) { if (globalThis.__blobsBroken) throw new Error("blob store down"); const all = globalThis.__blobs || []; return { blobs: (o && o.prefix) ? all.filter((b) => String(b.pathname).indexOf(o.prefix) === 0) : all }; }\n');
globalThis.__blobs = [];
const box = globalThis.__mail = {
  ready: false, fail: false, sent: [],
  async send(to, subject, html, text) { await tick(); if (this.fail) return { ok: false, error: 'smtp down' }; this.sent.push({ to: to, subject: subject, html: html, text: text }); return { ok: true }; },
};
const last = () => box.sent[box.sent.length - 1];
const minsAgo = (n) => new Date(Date.now() - n * 60000).toISOString();
// The real alerts and weekly-gathering modules, pointed at the stand-ins.
function realLib(name) {
  let src = readFile('api/_lib/' + name + '.js')
    .replace("from './logic.js'", "from '../api/_lib/logic.js'")
    .replace("from './store.js'", "from './.store-under-test.mjs'")
    .replace("from './mail.js'", "from './.mail-under-test.mjs'")
    .replace("from '@vercel/blob'", "from './.blob-under-test.mjs'");
  writeFile('tools/.' + name + '-under-test.mjs', src);
}
realLib('alerts');
realLib('titles');
siteUp = true;
files = { 'roadmap.json': JSON.stringify({ now: [{ id: 'outline', own: 'Pat', t: 'Outline a deliverable' }], next: [{ id: 'process', own: 'All three', t: 'Develop the process' }, { id: 'sandbox', own: 'All three', t: 'Put together the sandbox offer' }] }), 'whatsnew.json': '{"entries":[],"declined":[]}' };

group('Board endpoint');
{
  const board = await loadHandler('board');
  // What is really in the store today looks like this: posts with no ids, saved by the old page.
  const oldPosts = [{ by: 'Nate Treadwell', at: '2026-11-24T22:03:00.000Z', text: 'real post one' }, { by: 'Michael FitzGerald', at: '2026-11-22T02:20:00.000Z', text: 'real post two' }];
  db['beam-progress'] = { value: { items: { outline: { status: 'progress', by: 'someone', at: '2026-11-23T20:00:00.000Z' } }, messages: JSON.parse(JSON.stringify(oldPosts)) }, version: 7 };

  let r = await hit(board, 'GET');
  const oldIds = r.body.messages.map((m) => m.id);
  eq([r.code, r.body.messages.map((m) => ({ by: m.by, at: m.at, text: m.text })), Object.keys(r.body.items), r.body.sandbox], [200, oldPosts, ['outline'], false], 'GET returns the board as stored');
  ok(oldIds.length === 2 && oldIds.every(L.isPostId) && oldIds[0] !== oldIds[1], 'and gives each old post an id, so it can be replied to');
  eq([(await hit(board, 'GET')).body.messages.map((m) => m.id), r.body.people.map((p) => p.key)], [oldIds, ['nate', 'pat', 'mike']], 'the same ids every time, with the three of us for the Tag buttons');
  eq(db['beam-progress'].value.messages, oldPosts, 'reading the board changes nothing that is stored');
  r = await hit(board, 'POST', { action: 'post', by: 'Pat', text: 'hello' });
  eq([r.code, r.body.ok, r.body.board.messages.length], [201, true, 3], 'a post is added, and the reply carries the whole up-to-date board');
  eq(db['beam-progress'].value.messages.slice(0, 2), oldPosts, 'the posts that were already there are untouched');
  r = await hit(board, 'POST', { action: 'post', by: 'Pat', text: 'hello' });
  eq([r.code, r.body.duplicate, db['beam-progress'].value.messages.length], [200, true, 3], 'a double-click does not post twice');
  r = await hit(board, 'POST', { action: 'post', by: 'Pat', text: '' });
  eq(r.code, 400, 'an empty post is refused');
  r = await hit(board, 'POST', { action: 'status', id: 'process', status: 'blocked', by: 'Nate' });
  eq([r.code, r.body.board.items.process.status, r.body.board.items.outline.status, r.body.board.messages.length], [200, 'blocked', 'progress', 3], 'a status change touches only its own step');
  r = await hit(board, 'POST', { action: 'status', id: 'ghost', status: 'done' });
  eq(r.code, 400, 'a step that is not on the roadmap is refused');
  r = await hit(board, 'POST', { action: 'wipe' });
  eq(r.code, 400, 'an unknown action is refused');
  r = await hit(board, 'POST', { action: 'reset' });
  eq([r.code, db['beam-progress'].value.messages.length], [400, 3], 'the real board cannot be reset');
  r = await hit(board, 'PUT', { items: {}, messages: [] });
  eq([r.code, db['beam-progress'].value.messages.length], [405, 3], 'the whole board cannot be overwritten');
  r = await hit(board, 'DELETE');
  eq(r.code, 405, 'nothing can be deleted');

  // The bug this replaces. Pat has the page open; Nate posts; Pat, whose page has not
  // refreshed, changes a status.
  db.oldway = { value: { items: {}, messages: [{ by: 'A', at: 't', text: 'already there' }] }, version: 1 };
  const patsCopy = JSON.parse(JSON.stringify(db.oldway.value));                    // Pat opens the page
  db.oldway.value.messages.push({ by: 'Nate', at: 't2', text: 'Nate posts' });      // Nate posts
  patsCopy.items.outline = { status: 'done' };                                      // Pat changes a status...
  db.oldway.value = patsCopy;                                                       // ...and his page saves its whole copy
  ok(!db.oldway.value.messages.some((m) => m.text === 'Nate posts'), 'control: the old whole-page save ERASES a post made while your page was open');

  const before = db['beam-progress'].value.messages.length;
  await hit(board, 'POST', { action: 'post', by: 'Nate', text: 'Nate posts while Pat has the page open' });
  r = await hit(board, 'POST', { action: 'status', id: 'outline', status: 'done', by: 'Pat' });
  const now = db['beam-progress'].value;
  ok(now.messages.some((m) => m.text.indexOf('Nate posts') === 0) && now.items.outline.status === 'done', 'the new way: Pat\'s status change and Nate\'s post both survive');
  eq(r.body.board.messages.length, before + 1, 'and Pat\'s page is handed the up-to-date board, Nate\'s post included');

  const c0 = conflicts, jobs = [];
  for (let i = 0; i < 20; i++) jobs.push(hit(board, 'POST', { action: 'post', by: 'P' + (i % 3), text: 'burst ' + i }));
  ['outline', 'process', 'sandbox'].forEach((id, i) => jobs.push(hit(board, 'POST', { action: 'status', id: id, status: ['todo', 'progress', 'done'][i], by: 'S' + i })));
  const outs = await Promise.all(jobs);
  const v = db['beam-progress'].value;
  ok(outs.every((o) => o.code === 201 || o.code === 200), '20 posts and 3 status changes at the same instant: every one is accepted', outs.map((o) => o.code));
  eq(v.messages.filter((m) => m.text.indexOf('burst ') === 0).length, 20, 'all 20 posts are on the board');
  eq([v.items.outline.status, v.items.process.status, v.items.sandbox.status], ['todo', 'progress', 'done'], 'all 3 status changes took');
  eq(v.messages.slice(0, 2), oldPosts, 'and the original posts are still first, still untouched');
  ok(conflicts > c0, 'it really was contended (' + (conflicts - c0) + ' collisions caught and retried)');

  // Topics and replies.
  r = await hit(board, 'POST', { action: 'post', by: 'Pat', text: 'Replying to Nate', re: oldIds[0], tags: ['nate'], urgent: false });
  eq([r.code, r.body.post.re, r.body.post.tags, 'urgent' in r.body.post, r.body.post.text], [201, oldIds[0], ['nate'], false, 'Replying to Nate'], 'a reply is filed in its topic, with who it is for, and the reply to the page says so');
  const firstReply = r.body.post.id;
  r = await hit(board, 'POST', { action: 'post', by: 'Nate', text: 'Answering the reply', re: firstReply, urgent: true });
  eq([r.code, r.body.post.re, r.body.post.urgent], [201, oldIds[0], true], 'answering a reply lands in the same topic');
  eq(db['beam-progress'].value.messages.slice(0, 2), oldPosts, 'the old posts are still stored exactly as they were');
  let n0 = db['beam-progress'].value.messages.length;
  r = await hit(board, 'POST', { action: 'post', by: 'Pat', text: 'To nowhere', re: 'pzzzzzzzzzzzzzz' });
  eq([r.code, db['beam-progress'].value.messages.length], [404, n0], 'a reply to a post that is not on the board is refused, and nothing is saved');
  r = await hit(board, 'POST', { action: 'post', by: 'Pat', text: 'To nonsense', re: '../../x' });
  eq([r.code, db['beam-progress'].value.messages.length], [400, n0], 'and so is a reply to something that is not a post id');
  r = await hit(board, 'POST', { action: 'post', by: 'Pat', text: 'Replying to Nate', re: oldIds[0] });
  eq([r.code, r.body.duplicate, r.body.post.id, db['beam-progress'].value.messages.length], [200, true, firstReply, n0], 'a double-clicked reply is not posted twice, and the page is handed the one that was');
  const replies = [];
  for (let i = 0; i < 12; i++) replies.push(hit(board, 'POST', { action: 'post', by: 'P' + (i % 3), text: 'reply burst ' + i, re: oldIds[1] }));
  eq((await Promise.all(replies)).map((x) => x.code).filter((code) => code === 201).length, 12, '12 replies to one topic at the same instant: every one is accepted');
  r = await hit(board, 'GET');
  eq(r.body.messages.filter((m) => m.re === oldIds[1] && m.text.indexOf('reply burst ') === 0).length, 12, 'and all 12 are in that topic');
  ok(new Set(r.body.messages.map((m) => m.id)).size === r.body.messages.length && r.body.messages.every((m) => !m.re || r.body.messages.some((t) => t.id === m.re && !t.re)), 'every post has its own id, and every reply points at a real topic');

  const realBefore = JSON.stringify(db['beam-progress']);
  r = await hit(board, 'POST', { action: 'post', by: 'T', text: 'sandbox post' }, { sandbox: '1' });
  eq([r.code, db['beam-progress-sandbox'].value.messages.length, JSON.stringify(db['beam-progress']) === realBefore], [201, 1, true], 'sandbox: a post goes to separate storage and the real board is not touched');
  r = await hit(board, 'POST', { action: 'status', id: 'sandbox', status: 'blocked', by: 'T' }, { sandbox: '1' });
  eq([r.code, db['beam-progress-sandbox'].value.items.sandbox.status, JSON.stringify(db['beam-progress']) === realBefore], [200, 'blocked', true], 'sandbox: a status change likewise');
  r = await hit(board, 'GET', null, { sandbox: '1' });
  eq([r.body.sandbox, r.body.messages.length], [true, 1], 'sandbox: reading shows the sandbox, and says so');
  r = await hit(board, 'POST', { action: 'reset' }, { sandbox: '1' });
  eq([r.code, db['beam-progress-sandbox'].value, JSON.stringify(db['beam-progress']) === realBefore], [200, { items: {}, messages: [] }, true], 'sandbox: it can be emptied, and the real board is still untouched');
}

group('Meetings endpoint');
{
  const meetings = await loadHandler('meetings');
  const real = [
    { id: 'm1795394285335', date: '2026-11-21', title: 'First Partner Call', disc: 'real one', decisions: ['d'], actionItems: [{ item: 'i', owner: 'All' }], prog: '', by: 'Mike', at: '2026-11-22T00:00:00.000Z', source: 'manual' },
    { id: 'm1795483143658', date: '2026-11-22', title: 'Second', disc: 'real two', decisions: [], actionItems: [], prog: '', by: 'Mike', at: '2026-11-23T00:00:00.000Z', source: 'ai' },
  ];
  db['beam-meetings'] = { value: { meetings: JSON.parse(JSON.stringify(real)) }, version: 4 };

  let r = await hit(meetings, 'GET');
  eq([r.code, r.body.meetings, r.body.sandbox], [200, real, false], 'GET returns the log exactly as stored');
  r = await hit(meetings, 'POST', { action: 'add', meeting: { id: 'mHACK', date: '2026-11-25', title: 'By hand', disc: 'talked', prog: 'moved', by: 'Pat' } });
  ok(r.code === 201 && r.body.meeting.id !== 'mHACK' && r.body.meetings.length === 3, 'a meeting is added, with an id the server chose');
  eq(db['beam-meetings'].value.meetings.slice(0, 2), real, 'the meetings already logged are untouched');
  const addedId = r.body.meeting.id;
  r = await hit(meetings, 'POST', { action: 'add', meeting: { date: '2026-11-25', title: 'By hand', disc: 'talked', prog: 'moved', by: 'Pat' } });
  eq([r.code, r.body.duplicate, r.body.meeting.id, db['beam-meetings'].value.meetings.length], [200, true, addedId, 3], 'pressing Add twice logs it once');
  r = await hit(meetings, 'POST', { action: 'add', meeting: { title: 'nothing in it' } });
  eq(r.code, 400, 'an empty meeting is refused');
  r = await hit(meetings, 'POST', { action: 'remove' });
  eq(r.code, 400, 'remove with no id is refused');
  r = await hit(meetings, 'POST', { action: 'remove', id: 'mNOPE' });
  eq([r.code, r.body.removed, r.body.meetings.length], [200, false, 3], 'removing one that is not there changes nothing and is not an error');
  r = await hit(meetings, 'POST', { action: 'remove', id: addedId });
  eq([r.code, r.body.removed, db['beam-meetings'].value.meetings], [200, true, real], 'removing takes out exactly that meeting and leaves the rest as they were');
  r = await hit(meetings, 'POST', { action: 'reset' });
  eq([r.code, db['beam-meetings'].value.meetings.length], [400, 2], 'the real log cannot be reset');
  r = await hit(meetings, 'PUT', { meetings: [] });
  eq([r.code, db['beam-meetings'].value.meetings.length], [405, 2], 'the whole log cannot be overwritten');

  // The bug this replaces: Pat removes a meeting on a page that has not refreshed since Nate logged one.
  db.oldlog = { value: { meetings: [{ id: 'a' }, { id: 'b' }] }, version: 1 };
  const patsCopy = JSON.parse(JSON.stringify(db.oldlog.value));
  db.oldlog.value.meetings.push({ id: 'c', title: 'Nate logs a meeting' });
  patsCopy.meetings = patsCopy.meetings.filter((m) => m.id !== 'a');
  db.oldlog.value = patsCopy;
  ok(!db.oldlog.value.meetings.some((m) => m.id === 'c'), 'control: the old whole-page save ERASES a meeting logged while your page was open');

  const c0 = conflicts, jobs = [];
  for (let i = 0; i < 10; i++) jobs.push(hit(meetings, 'POST', { action: 'add', meeting: { date: '2026-11-26', title: 'Burst ' + i, disc: 'notes ' + i, by: 'P' + (i % 3), source: i % 2 ? 'ai' : 'manual' } }));
  jobs.push(hit(meetings, 'POST', { action: 'remove', id: real[0].id }));
  jobs.push(hit(meetings, 'POST', { action: 'remove', id: real[0].id }));
  const outs = await Promise.all(jobs);
  const list = db['beam-meetings'].value.meetings;
  ok(outs.every((o) => o.code === 200 || o.code === 201), '10 meetings logged while two people remove another: every request is accepted', outs.map((o) => o.code));
  eq(list.filter((m) => /^Burst /.test(m.title)).length, 10, 'all 10 new meetings are saved');
  ok(!list.some((m) => m.id === real[0].id), 'the removed meeting is gone');
  eq(list.find((m) => m.id === real[1].id), real[1], 'the meeting nobody touched is exactly as it was');
  eq(outs.slice(10).filter((o) => o.body.removed).length, 1, 'two people removing the same meeting: it is removed once, and neither sees an error');
  eq(new Set(list.map((m) => m.id)).size, list.length, 'every meeting has its own id');
  ok(conflicts > c0, 'it really was contended (' + (conflicts - c0) + ' collisions caught and retried)');

  const realBefore = JSON.stringify(db['beam-meetings']);
  r = await hit(meetings, 'POST', { action: 'add', meeting: { disc: 'sandbox meeting', by: 'T' } }, { sandbox: '1' });
  eq([r.code, db['beam-meetings-sandbox'].value.meetings.length, JSON.stringify(db['beam-meetings']) === realBefore], [201, 1, true], 'sandbox: a meeting goes to separate storage and the real log is not touched');
  r = await hit(meetings, 'POST', { action: 'remove', id: r.body.meeting.id }, { sandbox: '1' });
  eq([r.body.removed, db['beam-meetings-sandbox'].value.meetings.length, JSON.stringify(db['beam-meetings']) === realBefore], [true, 0, true], 'sandbox: removing likewise');
  await hit(meetings, 'POST', { action: 'add', meeting: { disc: 'another', by: 'T' } }, { sandbox: '1' });
  r = await hit(meetings, 'POST', { action: 'reset' }, { sandbox: '1' });
  eq([r.code, db['beam-meetings-sandbox'].value, JSON.stringify(db['beam-meetings']) === realBefore], [200, { meetings: [] }, true], 'sandbox: it can be emptied, and the real log is still untouched');
}

group('Suggestion alerts, end to end (with a fake mailbox)');
{
  const feedback = await loadHandler('feedback');
  const stored = () => L.listOf(db['beam-feedback'].value);
  const reset = (list) => { db['beam-feedback'] = { value: { feedback: list || [] }, version: (db['beam-feedback'] ? db['beam-feedback'].version : 0) + 1 }; box.sent = []; box.fail = false; box.ready = true; };
  const patch = (id, fields) => { const cur = db['beam-feedback']; db['beam-feedback'] = { value: { feedback: cur.value.feedback.map((e) => e.id === id ? Object.assign({}, e, fields) : e) }, version: cur.version + 1 }; };
  files['whatsnew.json'] = '{"entries":[],"declined":[]}';
  reset();

  let r = await hit(feedback, 'POST', { by: 'Nate', text: 'Make the logo bigger', page: 'index' });
  eq([r.code, r.body.alert, box.sent.length], [201, 'sent', 1], 'a suggestion is saved and Mike is emailed at once');
  eq([box.sent[0].to, box.sent[0].subject], [['mike@hub.test'], 'Suggestion from Nate: Make the logo bigger'], 'the email goes to Mike only, and says who and what');
  ok(box.sent[0].html.indexOf('Make the logo bigger') > 0 && box.sent[0].html.indexOf('on Our Vision') > 0 && box.sent[0].html.indexOf('Ref ' + r.body.entry.id) > 0, 'with the full text, the page it came from, and its reference');
  ok(stored()[0].mailed && !stored()[0].mailClaim, 'and it is recorded as mailed');
  eq(Object.keys(r.body.entry), ['id', 'by', 'at', 'text', 'page'], 'the page that sent it is not shown the private marks');
  r = await hit(feedback, 'GET');
  eq([Object.keys(r.body.open[0]), box.sent.length], [['id', 'by', 'at', 'text', 'page'], 1], 'reading the queue shows no private marks and sends nothing more');
  r = await hit(feedback, 'POST', { by: 'Nate', text: 'Make the logo bigger', page: 'index' });
  eq([r.body.duplicate, box.sent.length, stored().length], [true, 1, 1], 'a double-click does not email twice');

  box.fail = true;
  r = await hit(feedback, 'POST', { by: 'Pat', text: 'Sent while mail was down', page: 'guide' });
  eq([r.code, r.body.alert, stored().length, box.sent.length], [201, 'failed', 2, 1], 'if the email fails, the suggestion is still saved and its sender still sees it accepted');
  const pat = stored()[1];
  ok(!pat.mailed && !!pat.mailClaim, 'and it stays marked as not yet mailed');
  box.fail = false;
  await hit(feedback, 'GET');
  eq(box.sent.length, 1, 'a read straight afterwards does not hammer the mail server with a retry');
  patch(pat.id, { at: minsAgo(10), mailClaim: minsAgo(6) });      // a few minutes pass
  await hit(feedback, 'GET');
  eq([box.sent.length, last().subject, !!stored()[1].mailed], [2, 'Suggestion from Pat: Sent while mail was down', true], 'a few minutes later, anyone simply opening the queue sends the alert that failed');
  await hit(feedback, 'GET');
  eq(box.sent.length, 2, 'and it is not sent a second time');

  reset();
  box.ready = false;
  r = await hit(feedback, 'POST', { by: 'Mike', text: 'Sent before email was set up', page: 'build' });
  eq([r.code, r.body.alert, box.sent.length, stored().length], [201, 'off', 0, 1], 'before email is set up, suggestions save normally and nothing is sent');
  await hit(feedback, 'POST', { by: 'Nate', text: 'Another one before setup', page: 'guide' });
  await hit(feedback, 'GET');
  eq(box.sent.length, 0, 'reading the queue sends nothing either while email is off');
  box.ready = true;                                              // Mike adds the two settings
  stored().forEach((e) => patch(e.id, { at: minsAgo(30) }));
  await hit(feedback, 'GET');
  eq([box.sent.length, last().subject], [1, '2 suggestions waiting in the hub'], 'once email is set up, the ones that were waiting go out together in one email');
  ok(last().text.indexOf('Sent before email was set up') > 0 && last().text.indexOf('Another one before setup') > 0 && stored().every((e) => e.mailed), 'with every one of them in it');

  reset([{ id: 'fwaiting001', by: 'Pat', at: minsAgo(10), text: 'Waiting for its alert', page: 'guide' }]);
  await Promise.all([hit(feedback, 'GET'), hit(feedback, 'GET'), hit(feedback, 'GET'), hit(feedback, 'GET')]);
  eq(box.sent.length, 1, 'four people opening the queue at the same moment send that alert once, not four times');

  reset([{ id: 'folder00001', by: 'Pat', at: minsAgo(10), text: 'Older, never mailed', page: 'guide' }]);
  r = await hit(feedback, 'POST', { by: 'Nate', text: 'Newer', page: 'index' });
  eq([r.body.alert, box.sent.length, last().subject], ['sent', 1, '2 suggestions waiting in the hub'], 'a new suggestion takes an older unsent one along in the same email');
  ok(last().text.indexOf('Older, never mailed') < last().text.indexOf('Newer') && stored().every((e) => e.mailed), 'oldest first, and both are then marked as mailed');

  reset();
  const burst = await Promise.all([1, 2, 3, 4, 5].map((i) => hit(feedback, 'POST', { by: 'P' + i, text: 'At the same moment ' + i, page: 'guide' })));
  ok(burst.every((o) => o.code === 201) && stored().length === 5, 'five suggestions at the same instant are all saved');
  const mentioned = [1, 2, 3, 4, 5].filter((i) => box.sent.some((mail) => mail.text.indexOf('At the same moment ' + i) >= 0));
  eq(mentioned.length, 5, 'and every one of them reaches Mike');
  const times = [1, 2, 3, 4, 5].map((i) => box.sent.filter((mail) => mail.text.indexOf('At the same moment ' + i) >= 0).length);
  ok(times.every((n) => n === 1), 'each exactly once', times);

  const sixSent = [1, 2, 3, 4, 5, 6].map((i) => ({ id: 'fsent00000' + i, by: 'Nate', at: minsAgo(9), text: 'earlier ' + i, page: 'guide', mailed: minsAgo(i) }));
  reset(sixSent);
  r = await hit(feedback, 'POST', { by: 'Nate', text: 'The seventh in ten minutes', page: 'guide' });
  eq([r.code, r.body.alert, box.sent.length, stored().length], [201, 'held', 0, 7], 'after six alert emails in ten minutes, the next suggestion is saved but its email is held');
  sixSent.forEach((e, i) => patch(e.id, { mailed: minsAgo(11 + i) }));
  patch(stored()[6].id, { at: minsAgo(3) });
  await hit(feedback, 'GET');
  eq([box.sent.length, last().subject], [1, 'Suggestion from Nate: The seventh in ten minutes'], 'and it goes out as soon as the ten minutes have passed');

  reset();
  r = await hit(feedback, 'POST', { by: 'Claude (testing)', text: 'TEST load', page: 'guide', quiet: true });
  eq([r.body.alert, box.sent.length, stored()[0].mailed], ['skipped', 0, 'skip'], 'a quiet load-test suggestion emails nobody');
  patch(stored()[0].id, { at: minsAgo(30) });
  await hit(feedback, 'GET');
  eq(box.sent.length, 0, 'not later either');
  r = await hit(feedback, 'POST', { by: 'Claude (testing)', text: 'TEST alert check', page: 'guide' });
  ok(r.body.alert === 'sent' && last().subject === '[Test] Suggestion from Claude (testing): TEST alert check', 'a test that is not quiet does email, marked [Test]');
  r = await hit(feedback, 'POST', { by: 'Nate', text: 'A real one asking to be quiet', page: 'guide', quiet: true });
  eq([r.body.alert, box.sent.length], ['sent', 2], 'a real suggestion cannot be made quiet');

  reset([{ id: 'fcleared001', by: 'Pat', at: minsAgo(10), text: 'Built before its alert went out', page: 'guide' }]);
  files['whatsnew.json'] = JSON.stringify({ entries: [{ id: 'x', at: minsAgo(1), title: 'Done', what: 'w', resolves: ['fcleared001'] }], declined: [] });
  r = await hit(feedback, 'GET');
  eq([r.body.count, r.body.cleared, box.sent.length], [0, 1, 0], 'a suggestion already built and cleared is not emailed about afterwards');
  files['whatsnew.json'] = '{"entries":[],"declined":[]}';
}

group('The outbox: email handed to Claude to deliver');
{
  realLib('week');
  const outbox = await loadHandler('outbox');
  const board = await loadHandler('board'), meetings = await loadHandler('meetings'), feedback = await loadHandler('feedback'), bloblist = await loadHandler('blob-list');
  const PW = { pw: 'scooter' };
  const put = (key, value) => { db[key] = { value: value, version: ((db[key] || {}).version || 0) + 1 }; };
  const noWeekly = () => put('beam-digest-state', { lastSent: '2099-01-01', lastDaily: '2099-01-01' });   // keep the weekly and daily emails out of the way until their own tests
  const weeklyIn = (res) => res.body.mail.filter((m) => m.key.indexOf('w|') === 0);
  const dailyIn = (res) => res.body.mail.filter((m) => m.key.indexOf('d|') === 0);
  box.ready = false; box.fail = false; box.sent = [];                            // the hub cannot send: this is how the live site is set up
  process.env.BLOB_READ_WRITE_TOKEN = 't';
  files['whatsnew.json'] = '{"entries":[],"declined":[]}';
  put('beam-feedback', { feedback: [] });
  put('beam-progress', { items: {}, messages: [{ by: 'Nate', at: minsAgo(600), text: 'A post from long before alerts existed' }] });
  put('beam-meetings', { meetings: [{ id: 'mold', date: '2026-11-01', title: 'An old meeting', disc: 'old', decisions: [], actionItems: [], prog: '', by: 'Pat', at: minsAgo(900), source: 'manual' }] });
  delete db['beam-alert-state'];
  globalThis.__blobs = [{ pathname: 'Old file-AbCdEfGhIjKlMnOpQrStUvWx.pdf', uploadedAt: new Date(Date.now() - 3600000), size: 5000 }];
  noWeekly();

  let r = await hit(outbox, 'GET', null, {});
  eq(r.code, 401, 'the outbox needs the hub password');
  r = await hit(outbox, 'GET', null, PW);
  eq([r.code, r.body.count], [200, 0], 'first collection: nothing that was already in the hub is offered as news');

  // A day in the hub, with email switched off as it is on the live site.
  await hit(feedback, 'POST', { by: 'Nate', text: 'Make the logo bigger', page: 'index' });
  await hit(board, 'POST', { action: 'post', by: 'Pat', text: 'Deck is ready for review' });
  await hit(board, 'POST', { action: 'post', by: 'Mike', text: 'My own post' });
  await hit(board, 'POST', { action: 'status', id: 'outline', status: 'done', by: 'Pat' });
  await hit(board, 'POST', { action: 'status', id: 'process', status: 'progress', by: 'michael fitzgerald' });
  await hit(meetings, 'POST', { action: 'add', meeting: { date: '2026-11-26', title: 'Weekly sync', disc: 'We covered the outline.', decisions: ['a'], actionItems: [], by: 'Nate', source: 'ai' } });
  globalThis.__blobs.push({ pathname: 'Beam Deck v2-ZyXwVuTsRqPoNmLkJiHgFeDc.pptx', uploadedAt: new Date(), size: 2202009 });
  await hit(board, 'POST', { action: 'post', by: 'Nate', text: 'Done in the sandbox' }, { sandbox: '1' });
  eq(box.sent.length, 0, 'the hub itself sends nothing: it has no way to');
  const sug = L.listOf(db['beam-feedback'].value)[0];
  put('beam-feedback', { feedback: [Object.assign({}, sug, { at: minsAgo(5) })] });   // a few minutes pass

  r = await hit(outbox, 'GET', null, PW);
  eq(r.body.mail.map((m) => m.subject).sort(), [
    'Nate logged a meeting: Weekly sync',
    'New file in the Library: Beam Deck v2.pptx',
    'Pat moved "Outline a deliverable" to Done',
    'Pat posted on the board: Deck is ready for review',
    'Suggestion from Nate: Make the logo bigger',
  ], 'Claude collects: one email each for the suggestion, the post, the status change, the meeting and the upload');
  ok(r.body.mail.every((m) => m.to === 'mike'), 'each is addressed to Mike by role');
  ok(JSON.stringify(r.body).indexOf('@') < 0, 'and no email address appears anywhere in what the hub hands over');
  ok(r.body.mail.every((m) => m.text && m.html && m.html.length < 12000), 'each comes with a plain-text body and a small HTML body');
  ok(!/My own post|Done in the sandbox|Develop the process|long before|An old meeting|Old file/.test(JSON.stringify(r.body)), 'Mike\'s own actions, the sandbox, and everything from before are left out');
  const keys = r.body.mail.map((m) => m.key);

  r = await hit(outbox, 'GET', null, PW);
  eq(r.body.count, 0, 'collected again a moment later: nothing is handed out twice');
  r = await hit(outbox, 'POST', { sent: keys }, PW);
  eq([r.code, r.body.recorded], [200, 5], 'Claude reports all five sent');
  r = await hit(outbox, 'GET', null, PW);
  eq(r.body.count, 0, 'and they are never offered again');
  const marked = L.listOf(db['beam-feedback'].value)[0];
  ok(!!marked.mailed && !marked.mailClaim, 'the suggestion is recorded as mailed');
  r = await hit(feedback, 'GET');
  eq(Object.keys(r.body.open[0]), ['id', 'by', 'at', 'text', 'page'], 'while the queue page still shows it without any private marks');

  await hit(board, 'POST', { action: 'post', by: 'Nate', text: 'Collected but never sent' });
  r = await hit(outbox, 'GET', null, PW);
  eq(r.body.count, 1, 'a new post is collected');
  r = await hit(outbox, 'GET', null, PW);
  eq(r.body.count, 0, 'the collector goes quiet without reporting back; for now it is not offered again');
  put('beam-alert-state', Object.assign({}, db['beam-alert-state'].value, { claim: { posts: minsAgo(6) } }));
  r = await hit(outbox, 'GET', null, PW);
  eq([r.body.count, r.body.mail[0].subject], [1, 'Nate posted on the board: Collected but never sent'], 'a few minutes later it is offered again, so a crashed delivery loses nothing');
  await hit(outbox, 'POST', { sent: [r.body.mail[0].key] }, PW);

  await hit(board, 'POST', { action: 'post', by: 'Pat', text: 'Seen by a dry run' });
  const before = JSON.stringify(db['beam-alert-state']);
  r = await hit(outbox, 'GET', null, { pw: 'scooter', dry: '1' });
  eq([r.body.count, r.body.dry, JSON.stringify(db['beam-alert-state']) === before], [1, true, true], 'a dry run shows what is waiting and changes nothing');
  r = await hit(outbox, 'GET', null, PW);
  eq(r.body.count, 1, 'so the real collection still gets it');
  await hit(outbox, 'POST', { sent: [r.body.mail[0].key] }, PW);

  r = await hit(outbox, 'POST', { sent: ['nonsense', 'a|posts|' + new Date(Date.now() + 3600000).toISOString(), null, 'w|2099-12-27', 's|x'] }, PW);
  eq(r.body.recorded, 0, 'made-up keys record nothing');
  r = await hit(outbox, 'POST', { sent: keys }, PW);
  r = await hit(outbox, 'GET', null, PW);
  eq(r.body.count, 0, 'reporting the same emails sent twice does no harm');

  await hit(board, 'POST', { action: 'post', by: 'Nate', text: 'Three collectors at once' });
  const three = await Promise.all([hit(outbox, 'GET', null, PW), hit(outbox, 'GET', null, PW), hit(outbox, 'GET', null, PW)]);
  eq(three.reduce((n, o) => n + o.body.count, 0), 1, 'three collectors at the same instant: the email is handed to exactly one of them');
  await hit(outbox, 'POST', { sent: three.filter((o) => o.body.count)[0].body.mail.map((m) => m.key) }, PW);

  globalThis.__blobsBroken = true;
  await hit(board, 'POST', { action: 'post', by: 'Pat', text: 'While the Library was unreachable' });
  r = await hit(outbox, 'GET', null, PW);
  eq([r.code, r.body.count], [200, 1], 'if the Library cannot be read, the other alerts still come through');
  globalThis.__blobsBroken = false;
  await hit(outbox, 'POST', { sent: [r.body.mail[0].key] }, PW);

  // Tags, and posts sent to all three. Nate and Pat get these; Mike's alert already covers every post.
  {
    const collect = async () => (await hit(outbox, 'GET', null, PW)).body.mail;
    const send = async (mail) => { await hit(outbox, 'POST', { sent: mail.map((m) => m.key) }, PW); };
    const to = (mail) => mail.map((m) => m.to + ': ' + m.subject).sort();
    await send(await collect());

    await hit(board, 'POST', { action: 'post', by: 'Pat', text: 'Nate, can you check the deck?', tags: ['nate'] });
    let mail = await collect();
    eq(to(mail), ['mike: Pat posted on the board: Nate, can you check the deck?', 'nate: Pat tagged you on the board: Nate, can you check the deck?'], 'Pat tags Nate: Nate is emailed, Mike gets his usual alert, Pat gets nothing');
    const nateMail = mail.find((m) => m.to === 'nate');
    ok(/^a\|for-nate\|/.test(nateMail.key) && nateMail.html && nateMail.text.indexOf('You got this because you were tagged') > 0 && /board\.html#p[a-z0-9]+/.test(nateMail.text), 'Nate\'s email says why he got it and links to the topic');
    eq((await collect()).length, 0, 'collected again a moment later: nothing is handed out twice');
    await send(mail);
    eq((await collect()).length, 0, 'and once reported sent, never again');

    r = await hit(board, 'POST', { action: 'post', by: 'Mike', text: 'Yes or no on pricing by Friday', urgent: true });
    const pricing = r.body.post.id;
    mail = await collect();
    eq(to(mail), ['nate: For all three of us, from Mike: Yes or no on pricing by Friday', 'pat: For all three of us, from Mike: Yes or no on pricing by Friday'], 'Mike sends a post to all three: Nate and Pat are emailed, and Mike is not emailed his own post');
    await send(mail);

    await hit(board, 'POST', { action: 'post', by: 'Nate Treadwell', text: 'Yes from me. @Mike, can you draft it?', re: pricing });
    mail = await collect();
    eq(to(mail), ['mike: Nate Treadwell tagged you on the board: Yes from me. @Mike, can you draft it?'], 'Nate replies and writes @Mike: only Mike is emailed, and it says he was tagged');
    ok(mail[0].text.indexOf('In reply to Mike: “Yes or no on pricing by Friday”') > 0 && mail[0].text.indexOf('board.html#' + pricing) > 0, 'the email quotes what was answered and opens that topic');
    await send(mail);

    await hit(board, 'POST', { action: 'post', by: 'Pat', text: 'Call moved to 3 PM', urgent: true });
    await hit(board, 'POST', { action: 'post', by: 'Pat', text: 'An ordinary update' });
    mail = await collect();
    eq(to(mail), ['mike: 2 new posts on the board, 1 sent to all three of us', 'nate: For all three of us, from Pat: Call moved to 3 PM'], 'Pat sends one to all three and posts an ordinary update: Nate hears only about the first, and Pat about neither');
    r = await hit(outbox, 'POST', { sent: [mail.find((m) => m.to === 'nate').key] }, PW);
    eq(r.body.recorded, 1, 'reporting Nate\'s as sent');
    put('beam-alert-state', Object.assign({}, db['beam-alert-state'].value, { claim: {} }));   // Mike's was collected but never sent; its claim lapses
    mail = await collect();
    eq(to(mail), ['mike: 2 new posts on the board, 1 sent to all three of us'], 'leaves Mike\'s to be offered again, and does not resend Nate\'s');
    await send(mail);

    // The very first tag must not be missed, however long before the first collection it was posted.
    const st = JSON.parse(JSON.stringify(db['beam-alert-state'].value));
    delete st.seen['for-nate']; delete st.seen['for-pat'];
    put('beam-alert-state', st);
    const cur = db['beam-progress'].value;
    put('beam-progress', { items: cur.items, messages: [{ id: 'pmx2firsttag000', by: 'Mike', at: minsAgo(180), text: 'Tagged three hours before any collection', tags: ['nate'] }] });
    mail = await collect();
    eq(to(mail), ['nate: Mike tagged you on the board: Tagged three hours before any collection'], 'a tag made hours before nudges were first collected still reaches the person');
    await send(mail);

    // A dry look at the sandbox board: how the emails for a post are checked without a real post.
    await hit(board, 'POST', { action: 'reset' }, { sandbox: '1' });
    await hit(board, 'POST', { action: 'post', by: 'Tester (testing)', text: 'TEST tagging Pat in the sandbox', tags: ['pat'] }, { sandbox: '1' });
    const stateBefore = JSON.stringify(db['beam-alert-state']);
    r = await hit(outbox, 'GET', null, { pw: 'scooter', dry: '1', sandbox: '1' });
    eq(to(r.body.mail), ['mike: Tester (testing) posted on the board: TEST tagging Pat in the sandbox', 'pat: Tester (testing) tagged you on the board: TEST tagging Pat in the sandbox'], 'a dry look at the sandbox shows the emails a post there would cause');
    eq(JSON.stringify(db['beam-alert-state']), stateBefore, 'and changes nothing');
    r = await hit(outbox, 'GET', null, { pw: 'scooter', sandbox: '1' });
    eq(r.body.count, 0, 'a real collection never reads the sandbox, even when asked to');
    await hit(board, 'POST', { action: 'reset' }, { sandbox: '1' });
  }

  // The weekly summary. These pin the clock to a Sunday evening, then a Tuesday.
  put('beam-digest-state', { lastDaily: '2099-01-01' });
  r = await hit(outbox, 'GET', null, { pw: 'scooter', dry: '1', now: '2026-11-30T01:30:00Z' });
  let weekly = weeklyIn(r);
  eq([weekly.length, weekly[0] && weekly[0].key, weekly[0] && weekly[0].to], [1, 'w|2026-11-29', 'everyone'], 'Sunday 6:30 PM Mountain (dry run): the weekly summary is waiting, addressed to everyone');
  ok(/^Beam · /.test(weekly[0].subject) && weekly[0].text.indexOf('WHERE WE STAND') > 0 && weekly[0].text.indexOf('Outline a deliverable') > 0, 'with the roadmap in it');
  eq(db['beam-digest-state'].value, { lastDaily: '2099-01-01' }, 'and the dry run claimed nothing');
  r = await hit(outbox, 'GET', null, { pw: 'scooter', dry: '1', now: '2026-12-04T18:00:00Z' });
  eq(weeklyIn(r).length, 0, 'on a Friday (dry run): no weekly summary');
  r = await hit(outbox, 'GET', null, { pw: 'scooter', dry: '1', now: 'banana' });
  eq(r.code, 400, 'a nonsense date is refused');

  const realNow = Date.now;
  Date.now = () => Date.UTC(2026, 10, 30, 1, 30);            // Sunday Nov 29, 6:30 PM Mountain
  r = await hit(outbox, 'GET', null, PW);
  weekly = weeklyIn(r);
  const again = await hit(outbox, 'GET', null, PW);
  eq([weekly.length, weekly[0] && weekly[0].key, weeklyIn(again).length], [1, 'w|2026-11-29', 0], 'Sunday evening for real: collected once, and not handed out again a moment later');
  r = await hit(outbox, 'POST', { sent: ['w|2026-11-29'] }, PW);      // still Sunday evening
  Date.now = realNow;
  const ds = db['beam-digest-state'].value;
  eq([r.body.recorded, ds.lastSent, ds.lastVia, 'claim' in ds], [1, '2026-11-29', 'outbox', false], 'Claude reports it sent: the week is recorded as done');
  Date.now = () => Date.UTC(2026, 11, 1, 16, 0);             // Tuesday morning
  r = await hit(outbox, 'GET', null, PW);
  Date.now = realNow;
  eq(weeklyIn(r).length, 0, 'so on Tuesday it is not sent a second time');

  put('beam-digest-state', { lastDaily: '2099-01-01' });
  Date.now = () => Date.UTC(2026, 11, 1, 16, 0);             // Tuesday morning, and Sunday's never went (the Mac was off)
  r = await hit(outbox, 'GET', null, PW);
  Date.now = realNow;
  weekly = weeklyIn(r);
  eq([weekly.length, weekly[0] && weekly[0].key], [1, 'w|2026-11-29'], 'if the Mac was off all Sunday, the summary is still waiting on Tuesday, for the same week');

  // The daily email. The clock is pinned to a Tuesday years from now, so that only what
  // these tests do "that day" counts as that day's activity.
  const TUE_2PM = Date.UTC(2031, 2, 4, 21, 0), TUE_630PM = Date.UTC(2031, 2, 5, 1, 30), WED_8AM = Date.UTC(2031, 2, 5, 15, 0), WED_630PM = Date.UTC(2031, 2, 6, 1, 30);
  put('beam-digest-state', { lastSent: '2099-01-01' });
  Date.now = () => TUE_2PM;
  await hit(board, 'POST', { action: 'post', by: 'Nate', text: 'Posted on the pinned Tuesday' });
  Date.now = () => TUE_630PM;
  r = await hit(outbox, 'GET', null, PW);
  let daily = dailyIn(r);
  eq([daily.length, daily[0] && daily[0].key, daily[0] && daily[0].to, daily[0] && daily[0].subject], [1, 'd|2031-03-04', 'everyone', 'Beam \u00b7 what changed in the hub on Tue, Mar 4'], 'Tuesday 6:30 PM, and someone posted that day: the daily email is waiting, addressed to everyone');
  ok(daily[0].text.indexOf('Posted on the pinned Tuesday') > 0 && !!daily[0].html && daily[0].html.length < 12000, 'with the day\'s post in it, small enough to go in its designed form');
  eq(weeklyIn(r).length, 0, 'and it is not confused with the weekly summary');
  r = await hit(outbox, 'GET', null, PW);
  eq(dailyIn(r).length, 0, 'collected again a moment later: not handed out twice');
  r = await hit(outbox, 'POST', { sent: ['d|2031-03-04'] }, PW);
  eq([r.body.recorded, db['beam-digest-state'].value.lastDaily, 'dailyClaim' in db['beam-digest-state'].value], [1, '2031-03-04', false], 'Claude reports it sent: the day is recorded as done');
  Date.now = () => WED_8AM;
  r = await hit(outbox, 'GET', null, PW);
  eq(dailyIn(r).length, 0, 'the next morning it is not sent again');
  Date.now = () => WED_630PM;
  r = await hit(outbox, 'GET', null, PW);
  eq([dailyIn(r).length, db['beam-digest-state'].value.lastDaily], [0, '2031-03-05'], 'a day when nothing changed: no email goes out, and the day is noted as done');
  r = await hit(outbox, 'GET', null, { pw: 'scooter', dry: '1' });
  eq(dailyIn(r).length, 0, 'so it is not worked out again on the next check');

  put('beam-digest-state', { lastSent: '2099-01-01' });
  Date.now = () => WED_8AM;
  r = await hit(outbox, 'GET', null, PW);
  daily = dailyIn(r);
  eq([daily.length, daily[0] && daily[0].key], [1, 'd|2031-03-04'], 'if the Mac was shut on Tuesday evening, Tuesday\'s still goes out on Wednesday morning');
  Date.now = () => Date.UTC(2031, 2, 5, 19, 30);                // Wednesday 12:30 PM
  r = await hit(outbox, 'GET', null, { pw: 'scooter', dry: '1', now: '2031-03-05T19:30:00Z' });
  eq(dailyIn(r).length, 0, 'but by Wednesday afternoon it is too stale to send');
  Date.now = realNow;

  brokenKey = 'beam-meetings';
  r = await hit(outbox, 'GET', null, PW);
  brokenKey = '';
  eq(r.code, 502, 'if the store has a problem the collector is told, rather than handed a half-built list');
  noWeekly();
}

group('Topic titles, end to end (with a fake AI)');
{
  const board = await loadHandler('board'), outbox = await loadHandler('outbox');
  const ai = globalThis.__ai, SB = { sandbox: '1' }, KEY = 'beam-progress-sandbox';
  const tops = (r) => r.body.board.messages.filter((m) => !m.re);
  const realBoard = JSON.stringify(db['beam-progress']);
  db[KEY] = { value: { items: {}, messages: [] }, version: 1 };
  delete process.env.ANTHROPIC_API_KEY;
  ai.calls = [];

  // Posting never waits for the AI.
  let r = await hit(board, 'POST', { action: 'post', by: 'Pat', text: 'Can we agree a date for the offsite? I am free the week of the 14th.' }, SB);
  const A = r.body.post.id;
  eq([r.code, r.body.post.title, r.body.post.untitled, ai.calls.length], [201, 'Can we agree a date for the offsite?', true, 0], 'a new topic is saved at once, showing the start of the post as its title, with no AI call');
  r = await hit(board, 'GET', null, SB);
  eq([r.body.naming, r.body.messages[0].untitled], [false, true], 'with no AI key the board says titles are off');
  r = await hit(board, 'POST', { action: 'title' }, SB);
  eq([r.code, r.body.off, r.body.named, ai.calls.length, 'titles' in db[KEY].value], [200, true, 0, 0, false], 'and asking for titles does nothing, quietly');

  // With the key, the page's request names the topic.
  process.env.ANTHROPIC_API_KEY = 'test-key';
  ai.reply = () => says('"Offsite date for the week of the 14th."');
  r = await hit(board, 'GET', null, SB);
  eq([r.body.naming, ai.calls.length], [true, 0], 'with the key the board says titles are on; reading the board still never calls the AI');
  const before = JSON.stringify(db[KEY].value.messages);
  r = await hit(board, 'POST', { action: 'title' }, SB);
  eq([r.code, r.body.named, tops(r)[0].title, 'untitled' in tops(r)[0]], [200, 1, 'Offsite date for the week of the 14th', false], 'the title request has the AI name the topic, and hands back the board with the title on it');
  eq([ai.calls.length, ai.calls[0].key, ai.calls[0].model, ai.calls[0].system === L.TITLE_SYSTEM, ai.calls[0].asked], [1, 'test-key', 'claude-opus-5-5', true, 'Posted by Pat:\n\nCan we agree a date for the offsite? I am free the week of the 14th.'], 'one call, with the post as the text to name');
  eq([db[KEY].value.titles[A].t, JSON.stringify(db[KEY].value.messages) === before, 'naming' in db[KEY].value], ['Offsite date for the week of the 14th', true, false], 'the title is stored beside the posts; no post was changed');
  r = await hit(board, 'POST', { action: 'title' }, SB);
  eq([r.body.named, ai.calls.length, tops(r)[0].title], [0, 1, 'Offsite date for the week of the 14th'], 'a topic that has its title is never asked about again');
  r = await hit(board, 'GET', null, SB);
  eq([r.body.messages[0].title, 'untitled' in r.body.messages[0]], ['Offsite date for the week of the 14th', false], 'and everyone who opens the board sees it');

  // Replies, posts and statuses leave titles alone.
  ai.reply = () => says('Should never be asked');
  r = await hit(board, 'POST', { action: 'post', by: 'Nate', text: 'The 14th works for me.', re: A }, SB);
  eq([r.code, 'title' in r.body.post, tops(r)[0].title], [201, false, 'Offsite date for the week of the 14th'], 'a reply has no title of its own, and the topic keeps its title');
  r = await hit(board, 'POST', { action: 'title' }, SB);
  eq([r.body.named, ai.calls.length], [0, 1], 'a reply is never sent to the AI');
  r = await hit(board, 'POST', { action: 'status', id: 'outline', status: 'done', by: 'Pat' }, SB);
  eq([r.code, r.body.board.messages[0].title, db[KEY].value.titles[A].t], [200, 'Offsite date for the week of the 14th', 'Offsite date for the week of the 14th'], 'a status change keeps the titles too');

  // When the AI cannot help, nothing breaks and it is tried again later.
  r = await hit(board, 'POST', { action: 'post', by: 'Mike', text: 'The client call moved to Thursday.' }, SB);
  const B = r.body.post.id;
  for (const [what, reply] of [['is down', () => 'down'], ['returns an error', () => ({ status: 529, body: { error: 'overloaded' } })], ['declines', () => ({ status: 200, body: { stop_reason: 'refusal', content: [] } })], ['says nothing usable', () => says('""')]]) {
    delete db[KEY].value.naming;                      // as if enough time had passed to try again
    ai.reply = reply;
    r = await hit(board, 'POST', { action: 'title' }, SB);
    const t = tops(r).find((m) => m.id === B);
    eq([r.code, r.body.named, t.title, t.untitled, B in (db[KEY].value.titles || {})], [200, 0, 'The client call moved to Thursday', true, false], 'if the AI ' + what + ': no error, and the topic keeps showing the start of its post');
  }
  let n = ai.calls.length;
  ai.reply = () => says('Client call moved to Thursday');
  r = await hit(board, 'POST', { action: 'title' }, SB);
  eq([r.body.named, ai.calls.length], [0, n], 'right after a failed try it is not asked again (it waits first)');
  const realNow = Date.now;
  Date.now = () => realNow() + 61000;
  r = await hit(board, 'POST', { action: 'title' }, SB);
  Date.now = realNow;
  eq([r.body.named, tops(r).find((m) => m.id === B).title, ai.calls.length], [1, 'Client call moved to Thursday', n + 1], 'a minute later it is, and the title lands');

  // Many at once: each topic is asked about once.
  await hit(board, 'POST', { action: 'reset' }, SB);
  eq('titles' in db[KEY].value, false, 'emptying the sandbox clears its titles too');
  for (let i = 0; i < 3; i++) await hit(board, 'POST', { action: 'post', by: 'P' + i, text: 'Topic number ' + i + ' about something' }, SB);
  ai.calls = [];
  ai.reply = (body) => says('Named: ' + body.messages[0].content.split('\n\n')[1]);
  const many = await Promise.all([1, 2, 3, 4, 5, 6].map(() => hit(board, 'POST', { action: 'title' }, SB)));
  ok(many.every((x) => x.code === 200), 'six title requests at the same instant: every one is answered');
  eq([ai.calls.length, Object.keys(db[KEY].value.titles).length, db[KEY].value.messages.length], [3, 3, 3], 'three topics, three AI calls, three titles, and no post lost');
  r = await hit(board, 'GET', null, SB);
  ok(r.body.messages.every((m) => m.title === 'Named: ' + m.text && !m.untitled), 'each topic got the title written for its own post');
  // A post made while titles are being written is not lost, and neither are the titles.
  await hit(board, 'POST', { action: 'post', by: 'Late', text: 'Posted while the AI was thinking' }, SB);
  const racing = await Promise.all([hit(board, 'POST', { action: 'title' }, SB), hit(board, 'POST', { action: 'post', by: 'Pat', text: 'And another at the same moment' }, SB), hit(board, 'POST', { action: 'status', id: 'process', status: 'progress', by: 'Pat' }, SB)]);
  ok(racing.every((x) => x.code === 200 || x.code === 201) && db[KEY].value.messages.length === 5 && Object.keys(db[KEY].value.titles).length >= 4 && db[KEY].value.items.process.status === 'progress', 'titles, a new post and a status change at the same moment all land');
  eq(JSON.stringify(db['beam-progress']) === realBoard, true, 'none of this touched the real board');

  // The outbox names topics before it writes email, so the email can say which topic.
  const put = (key, value) => { db[key] = { value: value, version: ((db[key] || {}).version || 0) + 1 }; };
  put('beam-digest-state', { lastSent: '2099-01-01', lastDaily: '2099-01-01' });
  put('beam-progress', { items: {}, messages: [] });
  delete db['beam-alert-state'];
  await hit(outbox, 'GET', null, { pw: 'scooter' });                    // first look: start watching
  r = await hit(board, 'POST', { action: 'post', by: 'Pat', text: 'Draft of the pricing page is in the Library.' });
  const T = r.body.post.id;
  ai.calls = []; ai.reply = () => says('Pricing page draft');
  r = await hit(outbox, 'GET', null, { pw: 'scooter', dry: '1' });
  let mine = r.body.mail.filter((m) => m.key.indexOf('a|posts|') === 0);
  eq([mine.length, ai.calls.length, mine[0] && mine[0].text.indexOf('Topic:') < 0, 'titles' in db['beam-progress'].value], [1, 0, true, false], 'a dry look at the outbox never calls the AI and stores nothing');
  r = await hit(outbox, 'GET', null, { pw: 'scooter' });
  mine = r.body.mail.filter((m) => m.key.indexOf('a|posts|') === 0);
  eq([mine.length, ai.calls.length, db['beam-progress'].value.titles[T].t], [1, 1, 'Pricing page draft'], 'a real collection names the topic first');
  ok(mine[0].text.indexOf('(Topic: Pricing page draft.)') > 0 && mine[0].html.indexOf('Topic: Pricing page draft.') > 0, 'and the email about the post says which topic it is');
  await hit(outbox, 'POST', { sent: [mine[0].key] }, { pw: 'scooter' });
  r = await hit(board, 'POST', { action: 'post', by: 'Nate', text: 'Second topic, while the AI is down.' });
  ai.reply = () => 'down';
  r = await hit(outbox, 'GET', null, { pw: 'scooter' });
  mine = r.body.mail.filter((m) => m.key.indexOf('a|posts|') === 0);
  ok(r.code === 200 && mine.length === 1 && mine[0].text.indexOf('Second topic, while the AI is down.') > 0 && mine[0].text.indexOf('Topic:') < 0, 'if the AI is down the email still goes out, just without the topic line');
  delete process.env.ANTHROPIC_API_KEY;
  ai.reply = () => says('A title');
}

group('Alerts when the hub can send its own email');
{
  const board = await loadHandler('board'), meetings = await loadHandler('meetings'), bloblist = await loadHandler('blob-list');
  const put = (key, value) => { db[key] = { value: value, version: ((db[key] || {}).version || 0) + 1 }; };
  box.ready = true; box.fail = false; box.sent = [];
  put('beam-progress', { items: {}, messages: [{ by: 'Nate', at: minsAgo(600), text: 'From long before' }] });
  put('beam-meetings', { meetings: [] });
  delete db['beam-alert-state'];
  globalThis.__blobs = [{ pathname: 'Old file-AbCdEfGhIjKlMnOpQrStUvWx.pdf', uploadedAt: new Date(Date.now() - 3600000), size: 5000 }];

  await hit(board, 'GET');
  await hit(meetings, 'GET');
  let r = await hit(bloblist, 'GET', null, { pw: 'scooter' });
  eq([r.code, r.body.files.length, box.sent.length], [200, 1, 0], 'first look at the board, the meetings and the Library: nothing old is emailed');

  r = await hit(board, 'POST', { action: 'post', by: 'Nate', text: 'Deck is ready for review' });
  eq([r.code, box.sent.length, last().to, last().subject], [201, 1, ['mike@hub.test'], 'Nate posted on the board: Deck is ready for review'], 'someone posts: Mike is emailed with that very request');
  r = await hit(board, 'POST', { action: 'post', by: 'Michael FitzGerald', text: 'Thanks, looking now' });
  eq([r.code, box.sent.length], [201, 1], 'Mike posts: he is not emailed about his own post');
  r = await hit(board, 'POST', { action: 'status', id: 'outline', status: 'done', by: 'Pat' });
  eq([r.code, box.sent.length, last().subject], [200, 2, 'Pat moved "Outline a deliverable" to Done'], 'someone changes a roadmap status: emailed, with the step\'s real title');
  r = await hit(meetings, 'POST', { action: 'add', meeting: { date: '2026-11-26', title: 'Weekly sync', disc: 'We covered the outline.', decisions: ['a', 'b'], actionItems: [{ item: 'x', owner: 'Pat' }], by: 'Pat', source: 'ai' } });
  eq([r.code, box.sent.length, last().subject], [201, 3, 'Pat logged a meeting: Weekly sync'], 'someone logs a meeting: emailed');
  ok(last().text.indexOf('We covered the outline.') > 0 && last().text.indexOf('2 decisions, 1 action item') > 0, 'with the gist and the counts');
  r = await hit(meetings, 'POST', { action: 'remove', id: r.body.meeting.id });
  eq(box.sent.length, 3, 'removing a meeting emails nobody');

  globalThis.__blobs.push({ pathname: 'Beam Deck v2-ZyXwVuTsRqPoNmLkJiHgFeDc.pptx', uploadedAt: new Date(), size: 2202009 });
  r = await hit(bloblist, 'GET', null, { pw: 'scooter' }, { 'x-hub-by': 'Nate' });
  eq([box.sent.length, last().subject], [4, 'New file in the Library: Beam Deck v2.pptx'], 'someone uploads a file: emailed, with its clean name');
  ok(last().text.indexOf('2.1 MB') > 0 && last().text.indexOf('Nate') >= 0, 'its size, and who uploaded it');
  globalThis.__blobs.push({ pathname: 'Mikes notes-ZyXwVuTsRqPoNmLkJiHgFeDc.docx', uploadedAt: new Date(Date.now() + 5), size: 100 });
  await hit(bloblist, 'GET', null, { pw: 'scooter' }, { 'x-hub-by': 'Mike' });
  eq(box.sent.length, 4, 'Mike uploads a file: he is not emailed about it');
  globalThis.__blobs.push({ pathname: 'One-ZyXwVuTsRqPoNmLkJiHgFeDc.pdf', uploadedAt: new Date(Date.now() + 10), size: 1 }, { pathname: 'Two-ZyXwVuTsRqPoNmLkJiHgFeDc.pdf', uploadedAt: new Date(Date.now() + 11), size: 2 });
  await hit(bloblist, 'GET', null, { pw: 'scooter' });
  eq([box.sent.length, last().subject], [5, '2 new files in the Library'], 'two files uploaded together arrive as one email');
  r = await hit(bloblist, 'GET', null, { pw: 'wrong' });
  eq([r.code, box.sent.length], [401, 5], 'the Library list still needs its password');

  await hit(board, 'POST', { action: 'post', by: 'Nate', text: 'In the sandbox' }, { sandbox: '1' });
  await hit(board, 'POST', { action: 'status', id: 'sandbox', status: 'done', by: 'Nate' }, { sandbox: '1' });
  await hit(meetings, 'POST', { action: 'add', meeting: { disc: 'sandbox meeting', by: 'Nate' } }, { sandbox: '1' });
  eq(box.sent.length, 5, 'nothing done in the sandbox ever emails anyone');

  r = await hit(board, 'POST', { action: 'post', by: 'Nate', text: 'The sixth alert in ten minutes' });
  eq(box.sent.length, 6, 'a sixth alert in ten minutes still goes');
  r = await hit(board, 'POST', { action: 'post', by: 'Nate', text: 'The seventh is held' });
  eq([r.code, box.sent.length], [201, 6], 'the seventh is saved as normal, but its email is held');
  put('beam-alert-state', Object.assign({}, db['beam-alert-state'].value, { sent: [] }));      // ten minutes pass
  await hit(board, 'GET');
  eq([box.sent.length, last().subject], [7, 'Nate posted on the board: The seventh is held'], 'and goes out once the ten minutes have passed, just from someone opening the page');

  box.fail = true;
  r = await hit(board, 'POST', { action: 'post', by: 'Pat', text: 'Posted while mail was down' });
  eq([r.code, box.sent.length, r.body.board.messages.some((m) => m.text === 'Posted while mail was down')], [201, 7, true], 'if the email fails, the post is still saved and still shows');
  box.fail = false;
  await hit(board, 'GET');
  eq(box.sent.length, 7, 'a read straight afterwards does not hammer the mail server');
  put('beam-alert-state', Object.assign({}, db['beam-alert-state'].value, { claim: { posts: minsAgo(6) }, sent: [] }));
  await Promise.all([hit(board, 'GET'), hit(board, 'GET'), hit(board, 'GET'), hit(board, 'GET')]);
  eq([box.sent.length, last().subject], [8, 'Pat posted on the board: Posted while mail was down'], 'a few minutes later four people open the board at once: the missed alert goes out, once');

  brokenKey = 'beam-alert-state';
  r = await hit(board, 'POST', { action: 'post', by: 'Nate', text: 'Posted while the alert record was broken' });
  const read = await hit(board, 'GET');
  brokenKey = '';
  eq([r.code, read.code, read.body.messages.some((m) => m.text === 'Posted while the alert record was broken')], [201, 200, true], 'a problem in the alert machinery never breaks posting or reading');
  box.ready = false;
}

group('Files in posts, end to end');
{
  const board = await loadHandler('board'), bloblist = await loadHandler('blob-list');
  const put = (key, value) => { db[key] = { value: value, version: ((db[key] || {}).version || 0) + 1 }; };
  const DECK = 'Beam Deck v2-ZyXwVuTsRqPoNmLkJiHgFeDc.pptx', PLAN = 'Plan-AbCdEfGhIjKlMnOpQrStUvWx.docx', NEW = 'Plan v2-QwErTyUiOpAsDfGhJkLzXcVb.docx';
  box.ready = true; box.fail = false; box.sent = [];
  put('beam-progress', { items: {}, messages: [] });
  delete db['beam-alert-state']; delete db['beam-progress-sandbox'];
  globalThis.__blobsBroken = false;
  globalThis.__blobs = [{ pathname: DECK, uploadedAt: new Date(Date.now() - 3600000), size: 2202009 }, { pathname: PLAN, uploadedAt: new Date(Date.now() - 3500000), size: 4000 }];
  await hit(board, 'GET');
  await hit(bloblist, 'GET', null, { pw: 'scooter' });       // first look at both: nothing old is emailed

  let r = await hit(board, 'POST', { action: 'post', by: 'Nate', text: 'Slide 4 needs the new numbers', about: { path: DECK } });
  eq([r.code, r.body.post.title, r.body.post.about, !!r.body.post.untitled], [201, 'Beam Deck v2.pptx', { path: DECK, name: 'Beam Deck v2.pptx' }, false], 'a comment on a file opens that file\'s thread, titled with the file\'s name');
  const thread = r.body.post.id;
  ok(box.sent.length === 1 && /About the file Beam Deck v2\.pptx\./.test(last().text), 'and the email to Mike says which file it is about', last() && last().text);
  r = await hit(board, 'POST', { action: 'post', by: 'Pat', text: 'Agreed, and slide 6', about: { path: DECK } });
  eq([r.code, r.body.post.re, r.body.post.about, r.body.board.messages.filter((m) => !m.re).length], [201, thread, undefined, 1], 'a second comment on the same file joins the same thread: one thread per file');
  r = await hit(board, 'POST', { action: 'post', by: 'Pat', text: 'About a file that is gone', about: { path: 'Gone-AbCdEfGhIjKlMnOpQrStUvWx.pdf' } });
  eq([r.code, /Gone\.pdf.*not in Our Library/.test(r.body.error), db['beam-progress'].value.messages.length], [404, true, 2], 'a comment on a file that is not in the Library is refused, by name');

  globalThis.__blobs.push({ pathname: NEW, uploadedAt: new Date(), size: 5100 });
  const before = box.sent.length;
  r = await hit(board, 'POST', { action: 'post', by: 'Pat', text: '', re: thread, files: [{ path: NEW, size: 5100 }] });
  eq([r.code, r.body.post.text, r.body.post.files], [201, 'Posted a document: Plan v2.docx', [{ path: NEW, name: 'Plan v2.docx', size: 5100 }]], 'a document can be posted in a thread with no words');
  eq([box.sent.length - before, /Document: Plan v2\.docx \(5 KB\)\./.test(last().text)], [1, true], 'Mike is emailed about the post, and the email names the document');
  await hit(bloblist, 'GET', null, { pw: 'scooter' });
  eq(box.sent.length - before, 1, 'and the Library does not announce that document a second time');
  globalThis.__blobs.push({ pathname: 'Other-ZyXwVuTsRqPoNmLkJiHgFeDc.pdf', uploadedAt: new Date(Date.now() + 20), size: 9 });
  await hit(bloblist, 'GET', null, { pw: 'scooter' }, { 'x-hub-by': 'Nate' });
  eq([box.sent.length - before, last().subject], [2, 'New file in the Library: Other.pdf'], 'a file added the ordinary way is still announced, alone');
  globalThis.__blobs.push({ pathname: 'Visuals for our principles/1 - Our principle-ZyXwVuTsRqPoNmLkJiHgFeDc.png', uploadedAt: new Date(Date.now() + 40), size: 3 }, { pathname: 'Visuals for our principles/2 - People process systems-ZyXwVuTsRqPoNmLkJiHgFeDc.png', uploadedAt: new Date(Date.now() + 41), size: 4 });
  r = await hit(bloblist, 'GET', null, { pw: 'scooter' }, { 'x-hub-by': 'Pat' });
  eq([box.sent.length - before, last().subject], [3, '2 new files in the Library, in the folder Visuals for our principles'], 'a folder dropped in one go: one email, and the subject names the folder');
  ok(last().text.indexOf('1 - Our principle.png') > 0 && last().text.indexOf('2 - People process systems.png') > 0 && last().text.indexOf('Pat') >= 0, 'listing each file in it, and who added them', last().text);
  eq(r.body.files.filter((f) => f.folder).map((f) => f.folder + ' > ' + f.pathname.slice(f.folder.length + 1, f.folder.length + 4)).sort(), ['Visuals for our principles > 1 -', 'Visuals for our principles > 2 -'], 'the list says which folder each file is in');
  ok(r.body.files.some((f) => f.folder === '' && /^Other-/.test(f.pathname)) && r.body.files.every((f) => typeof f.folder === 'string'), 'and a loose file has an empty folder');

  r = await hit(board, 'POST', { action: 'post', by: 'Nate', text: 'x', files: [{ path: 'Nope-AbCdEfGhIjKlMnOpQrStUvWx.pdf' }] });
  eq([r.code, r.body.gone], [404, { files: ['Nope-AbCdEfGhIjKlMnOpQrStUvWx.pdf'] }], 'a post carrying a document that is not in the Library is refused, and the reply says which');

  // Linking what is already in the Library: a folder, and a file that was added days ago.
  const VIS = 'Visuals for our principles', OLD = 'Other-ZyXwVuTsRqPoNmLkJiHgFeDc.pdf';
  const sentBeforeLink = box.sent.length, postsBeforeLink = db['beam-progress'].value.messages.length;
  r = await hit(board, 'POST', { action: 'post', by: 'Pat', text: 'The pictures for this are in the Library', re: thread, folders: [VIS], files: [{ path: OLD, size: 9 }] });
  eq([r.code, r.body.post.folders, r.body.post.files], [201, [VIS], [{ path: OLD, name: 'Other.pdf', size: 9 }]], 'a post can link a folder in the Library and a file that was already there');
  eq([box.sent.length - sentBeforeLink, /Document: Other\.pdf \(9 B\)\. Folder: Visuals for our principles\./.test(last().text)], [1, true], 'Mike is emailed about the post, and the email names the document and the folder');
  await hit(bloblist, 'GET', null, { pw: 'scooter' });
  eq(box.sent.length - sentBeforeLink, 1, 'and nothing in the linked folder is announced again as a new file');
  r = await hit(board, 'POST', { action: 'post', by: 'Pat', text: '', re: thread, folders: [VIS] });
  eq([r.code, r.body.post.text, r.body.post.files], [201, 'Linked a folder: ' + VIS, undefined], 'a folder can be linked with no words');
  r = await hit(board, 'GET');
  eq(r.body.messages.filter((m) => m.folders).map((m) => m.folders), [[VIS], [VIS]], 'and the board shows the folder on both posts to everyone');
  r = await hit(board, 'POST', { action: 'post', by: 'Pat', text: 'x', re: thread, folders: ['No such folder'] });
  eq([r.code, r.body.gone, /The folder “No such folder” is not in Our Library/.test(r.body.error)], [404, { folders: ['No such folder'] }, true], 'a folder that is not in the Library is refused by name, and the reply says which');
  r = await hit(board, 'POST', { action: 'post', by: 'Pat', text: 'x', re: thread, folders: ['Visuals'] });
  eq(r.code, 404, 'the start of a folder\'s name is not that folder');
  r = await hit(board, 'POST', { action: 'post', by: 'Pat', text: 'x', re: thread, folders: ['Visuals for our principles/1 - Our principle-ZyXwVuTsRqPoNmLkJiHgFeDc.png'] });
  eq(r.code, 400, 'a path is not a folder name');
  r = await hit(board, 'POST', { action: 'post', by: 'Pat', text: 'x', re: thread, folders: [VIS], files: [{ path: 'Nope-AbCdEfGhIjKlMnOpQrStUvWx.pdf' }] });
  eq([r.code, r.body.gone], [404, { files: ['Nope-AbCdEfGhIjKlMnOpQrStUvWx.pdf'] }], 'with a good folder and a missing document, the document is what is named');
  eq(db['beam-progress'].value.messages.length - postsBeforeLink, 2, 'and none of the refused posts was saved');
  globalThis.__blobsBroken = true;
  r = await hit(board, 'POST', { action: 'post', by: 'Pat', text: 'folder, store down', re: thread, folders: [VIS] });
  eq([r.code, /check the folder/.test(r.body.error)], [502, true], 'if the Library cannot be reached to check a folder, nothing is posted');
  globalThis.__blobsBroken = false;
  r = await hit(board, 'POST', { action: 'post', by: 'Nate', text: 'x', files: [{ path: '../secret' }] });
  eq(r.code, 400, 'a path the Library could not have made is refused');
  globalThis.__blobsBroken = true;
  const n = db['beam-progress'].value.messages.length;
  r = await hit(board, 'POST', { action: 'post', by: 'Nate', text: 'with the store down', files: [{ path: NEW }] });
  eq([r.code, db['beam-progress'].value.messages.length], [502, n], 'if the Library cannot be reached to check, nothing is posted');
  r = await hit(board, 'POST', { action: 'post', by: 'Nate', text: 'no files, store down' });
  eq(r.code, 201, 'a post with no files does not depend on the Library at all');
  r = await hit(bloblist, 'GET', null, { pw: 'scooter' });
  eq(r.code, 500, 'and the Library list reports its own outage as before');
  globalThis.__blobsBroken = false;

  brokenKey = 'beam-progress';
  r = await hit(bloblist, 'GET', null, { pw: 'scooter' });
  brokenKey = '';
  eq([r.code, r.body.files.length], [200, 6], 'the Library still lists its files when the board cannot be read');

  r = await hit(board, 'POST', { action: 'post', by: 'Nate', text: 'sandbox comment', about: { path: PLAN } }, { sandbox: '1' });
  eq([r.code, r.body.post.title, db['beam-progress'].value.messages.some((m) => m.text === 'sandbox comment')], [201, 'Plan.docx', false], 'files work in the sandbox, and nothing lands on the real board');
  const TRIAL = 'Trial-MnBvCxZlKjHgFdSaPoIuYtRe.pdf', sentBefore = box.sent.length;
  globalThis.__blobs.push({ pathname: TRIAL, uploadedAt: new Date(Date.now() + 40), size: 12 });
  r = await hit(board, 'POST', { action: 'post', by: 'Nate', text: 'trying a document', files: [{ path: TRIAL }] }, { sandbox: '1' });
  await hit(bloblist, 'GET', null, { pw: 'scooter' });
  eq([r.code, box.sent.length - sentBefore], [201, 0], 'a document posted in the sandbox causes no email at all, not even as a new Library file');

  // The same, when the hub cannot send and the outbox hands the email to Claude (how the live site runs).
  const outbox = await loadHandler('outbox'), PW = { pw: 'scooter' };
  const kinds = (res) => res.body.mail.map((m) => m.key.split('|').slice(0, 2).join('|')).sort();
  box.ready = false; box.sent = [];
  process.env.BLOB_READ_WRITE_TOKEN = 't';
  put('beam-digest-state', { lastSent: '2099-01-01', lastDaily: '2099-01-01' });
  put('beam-feedback', { feedback: [] });
  put('beam-progress', { items: {}, messages: [] });
  delete db['beam-alert-state'];
  globalThis.__blobs = [{ pathname: DECK, uploadedAt: new Date(Date.now() - 3600000), size: 2202009 }];
  r = await hit(outbox, 'GET', null, PW);
  eq(r.body.count, 0, 'the outbox starts with nothing to hand over');
  globalThis.__blobs.push({ pathname: NEW, uploadedAt: new Date(), size: 5100 });
  await hit(board, 'POST', { action: 'post', by: 'Pat', text: 'The new plan', files: [{ path: NEW, size: 5100 }] });
  globalThis.__blobs.push({ pathname: TRIAL, uploadedAt: new Date(Date.now() + 5), size: 12 });      // still on the sandbox board from above
  r = await hit(outbox, 'GET', null, { pw: 'scooter', dry: '1' });
  eq([kinds(r), /Document: Plan v2\.docx \(5 KB\)\./.test(r.body.mail[0].text)], [['a|posts'], true], 'the outbox hands over one email for a post with a document: the post, naming the document, and no "new file" email');
  r = await hit(outbox, 'GET', null, { pw: 'scooter', dry: '1', sandbox: '1' });
  eq(kinds(r).indexOf('a|files'), -1, 'and a dry look at the sandbox board leaves it out as well');
  globalThis.__blobs.push({ pathname: 'Loose-ZyXwVuTsRqPoNmLkJiHgFeDc.pdf', uploadedAt: new Date(Date.now() + 10), size: 9 });
  r = await hit(outbox, 'GET', null, PW);
  const fileMail = r.body.mail.filter((m) => m.key.indexOf('a|files') === 0)[0];
  eq([kinds(r), fileMail && fileMail.subject], [['a|files', 'a|posts'], 'New file in the Library: Loose.pdf'], 'a file added the ordinary way is still handed over, alone');
  brokenKey = 'beam-progress-sandbox';
  r = await hit(outbox, 'GET', null, { pw: 'scooter', dry: '1' });
  brokenKey = '';
  eq(r.code, 200, 'the outbox still answers when the sandbox board cannot be read');
  await hit(outbox, 'POST', { sent: r.body.mail.map((m) => m.key) }, PW);
  delete db['beam-progress-sandbox'];
  box.sent = [];
}

group('A meeting keeps its document, end to end');
{
  const meetings = await loadHandler('meetings'), bloblist = await loadHandler('blob-list'), outbox = await loadHandler('outbox');
  const put = (key, value) => { db[key] = { value: value, version: ((db[key] || {}).version || 0) + 1 }; };
  const TR = 'Call transcript-AbCdEfGhIjKlMnOpQrStUvWx.docx', OLD = 'Old-ZyXwVuTsRqPoNmLkJiHgFeDc.pdf', TRIAL = 'Trial notes-MnBvCxZlKjHgFdSaPoIuYtRe.txt', PW = { pw: 'scooter' };
  const kept = [{ path: TR, name: 'Call transcript.docx', size: 16145 }];
  box.ready = true; box.fail = false; box.sent = [];
  put('beam-meetings', { meetings: [] }); put('beam-progress', { items: {}, messages: [] });
  delete db['beam-meetings-sandbox']; delete db['beam-progress-sandbox']; delete db['beam-alert-state'];
  globalThis.__blobsBroken = false;
  globalThis.__blobs = [{ pathname: OLD, uploadedAt: new Date(Date.now() - 3600000), size: 9 }];
  await hit(meetings, 'GET');
  await hit(bloblist, 'GET', null, PW);       // first look at both: nothing old is emailed

  globalThis.__blobs.push({ pathname: TR, uploadedAt: new Date(), size: 16145 });
  let r = await hit(meetings, 'POST', { action: 'add', meeting: { title: 'What we do', disc: 'We talked it through.', decisions: ['One page only'], by: 'Nate', source: 'ai', files: [{ path: TR, size: 16145, name: 'evil.exe' }] } });
  eq([r.code, r.body.meeting.files, db['beam-meetings'].value.meetings[0].files], [201, kept, kept], 'a meeting is saved with its document: a pointer into Our Library, named from its path');
  ok(box.sent.length === 1 && /Document: Call transcript\.docx \(16 KB\)\./.test(last().text), 'the email to Mike about the meeting names the document', last() && last().text);
  await hit(bloblist, 'GET', null, PW);
  eq(box.sent.length, 1, 'and the Library does not announce that document a second time');
  r = await hit(meetings, 'GET');
  eq(r.body.meetings[0].files, kept, 'the page is sent the document with the meeting');

  r = await hit(meetings, 'POST', { action: 'add', meeting: { disc: 'x', by: 'Nate', files: [{ path: 'Gone-AbCdEfGhIjKlMnOpQrStUvWx.docx' }] } });
  eq([r.code, /Gone\.docx.*not in Our Library/.test(r.body.error), db['beam-meetings'].value.meetings.length], [404, true, 1], 'a meeting pointing at a file that is not in the Library is refused, by name');
  r = await hit(meetings, 'POST', { action: 'add', meeting: { disc: 'x', by: 'Nate', files: [{ path: '../secret' }] } });
  eq(r.code, 400, 'a path the Library could not have made is refused');
  globalThis.__blobsBroken = true;
  r = await hit(meetings, 'POST', { action: 'add', meeting: { disc: 'with the store down', by: 'Nate', files: [{ path: TR }] } });
  eq([r.code, db['beam-meetings'].value.meetings.length], [502, 1], 'if the Library cannot be reached to check, nothing is saved');
  r = await hit(meetings, 'POST', { action: 'add', meeting: { disc: 'no file, store down', by: 'Nate' } });
  eq(r.code, 201, 'a meeting with no document does not depend on the Library at all');
  globalThis.__blobsBroken = false;

  r = await hit(meetings, 'POST', { action: 'remove', id: db['beam-meetings'].value.meetings[0].id });
  eq([r.body.removed, globalThis.__blobs.some((b) => b.pathname === TR)], [true, true], 'removing the meeting leaves its document in the Library');
  const loose = box.sent.length;
  await hit(bloblist, 'GET', null, PW);
  eq([box.sent.length - loose, last().subject], [1, 'New file in the Library: Call transcript.docx'], 'and from then on it is an ordinary Library file, announced as one');

  const before = box.sent.length;
  globalThis.__blobs.push({ pathname: TRIAL, uploadedAt: new Date(Date.now() + 40), size: 12 });
  r = await hit(meetings, 'POST', { action: 'add', meeting: { disc: 'trying a document', by: 'Nate', files: [{ path: TRIAL }] } }, { sandbox: '1' });
  await hit(bloblist, 'GET', null, PW);
  eq([r.code, box.sent.length - before], [201, 0], 'a document kept with a sandbox meeting causes no email at all, not even as a new Library file');
  brokenKey = 'beam-meetings-sandbox';
  r = await hit(bloblist, 'GET', null, PW);
  brokenKey = '';
  eq([r.code, r.body.files.length], [200, 3], 'the Library still lists its files when a meeting log cannot be read');

  // The same, when the hub cannot send and the outbox hands the email to Claude (how the live site runs).
  const kinds = (res) => res.body.mail.map((m) => m.key.split('|').slice(0, 2).join('|')).sort();
  box.ready = false; box.sent = [];
  process.env.BLOB_READ_WRITE_TOKEN = 't';
  put('beam-digest-state', { lastSent: '2099-01-01', lastDaily: '2099-01-01' });
  put('beam-feedback', { feedback: [] });
  put('beam-meetings', { meetings: [] });
  delete db['beam-alert-state'];
  globalThis.__blobs = [{ pathname: OLD, uploadedAt: new Date(Date.now() - 3600000), size: 9 }];
  r = await hit(outbox, 'GET', null, PW);
  eq(r.body.count, 0, 'the outbox starts with nothing to hand over');
  globalThis.__blobs.push({ pathname: TR, uploadedAt: new Date(), size: 16145 });
  await hit(meetings, 'POST', { action: 'add', meeting: { title: 'What we do', disc: 'We talked it through.', by: 'Pat', source: 'ai', files: [{ path: TR, size: 16145 }] } });
  globalThis.__blobs.push({ pathname: TRIAL, uploadedAt: new Date(Date.now() + 5), size: 12 });      // still on the sandbox log from above
  r = await hit(outbox, 'GET', null, { pw: 'scooter', dry: '1' });
  eq([kinds(r), /Document: Call transcript\.docx \(16 KB\)\./.test(r.body.mail[0].text)], [['a|meetings'], true], 'the outbox hands over one email for a meeting with a document: the meeting, naming the document, and no "new file" email');
  brokenKey = 'beam-meetings-sandbox';
  r = await hit(outbox, 'GET', null, { pw: 'scooter', dry: '1' });
  brokenKey = '';
  eq(r.code, 200, 'the outbox still answers when the sandbox meeting log cannot be read');
  r = await hit(outbox, 'GET', null, PW);
  await hit(outbox, 'POST', { sent: r.body.mail.map((m) => m.key) }, PW);
  delete db['beam-meetings-sandbox'];
  put('beam-meetings', { meetings: [] });
  box.sent = [];
}

group('Mail settings (the real module)');
{
  writeFile('tools/.mailreal-under-test.mjs', readFile('api/_lib/mail.js').replace("from './logic.js'", "from '../api/_lib/logic.js'"));
  const M = await import('./.mailreal-under-test.mjs');
  const env = process.env;
  eq([M.mailReady(), M.provider(), M.adminAddress()], [false, null, ''], 'with nothing set, the hub cannot send, and knows it');
  env.DIGEST_TO = 'mike@gmail.test, nate@x.test,pat@y.test';
  eq([M.mailReady(), M.adminAddress(), M.recipients().length], [false, 'mike@gmail.test', 3], 'the recipient list alone is not enough; the first address is the one alerts go to');
  env.GMAIL_APP_PASSWORD = 'abcd efgh ijkl mnop';
  eq([M.mailReady(), M.provider()], [true, 'gmail'], 'the list plus the app password: ready, sending as the first address');
  delete env.DIGEST_TO;
  eq([M.mailReady(), M.provider()], [false, null], 'an app password with nobody to send to is not ready');
  env.GMAIL_USER = 'hub@gmail.test';
  eq([M.provider(), M.mailReady()], ['gmail', false], 'naming a Gmail account still needs the recipient list');
  env.DIGEST_TO = 'mike@gmail.test';
  env.RESEND_API_KEY = 'k'; env.DIGEST_FROM = 'Beam <hub@beam.test>';
  eq(M.provider(), 'resend', 'a Resend key and sender take over from Gmail');
  const out = await M.sendMail(['a@b.test'], 's', 'h', 't', 1);
  ok(out.ok === false && typeof out.error === 'string' && out.error.length > 0, 'a send that blows up is reported as a failure, never thrown', out);
  eq(M.redact('Invalid login for mike.f@gmail.com (nate@x.org), see <pat@y.co>'), 'Invalid login for [address] ([address]), see <[address]>', 'addresses in an error message are masked');
  ['DIGEST_TO', 'GMAIL_APP_PASSWORD', 'GMAIL_USER', 'RESEND_API_KEY', 'DIGEST_FROM'].forEach((k) => { delete env[k]; });
}

group('Store problems are reported, not swallowed');
{
  const real = globalThis.fetch;
  globalThis.fetch = async () => res(500, { error: 'boom' });
  let threw = '';
  try { await S.kvGet('x'); } catch (e) { threw = String(e.message); }
  ok(/store read failed \(HTTP 500\)/.test(threw), 'a store outage is an error the caller sees', threw);
  globalThis.fetch = async () => res(200, { key: 'x', value: null });
  threw = '';
  try { await S.kvGet('x'); } catch (e) { threw = String(e.message); }
  ok(/does not report versions/.test(threw), 'a store without versioning is refused rather than used unsafely', threw);
  globalThis.fetch = real;
}

print('\n' + (fail ? 'FAILED: ' + fail + ' of ' + (pass + fail) + ' checks failed' : 'ALL ' + pass + ' CHECKS PASSED'));
