// Unit tests for api/_lib/logic.js. No server, no network, no Node needed. Run with the
// JavaScript engine that ships with macOS:
//
//   /System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc -m tools/test-logic.js
//
// Prints one line per check and a total. "FAIL" anywhere means do not deploy.
import * as L from '../api/_lib/logic.js';

let pass = 0, fail = 0;
function ok(cond, name, detail) {
  if (cond) { pass++; print('  ok    ' + name); }
  else { fail++; print('  FAIL  ' + name + (detail !== undefined ? '   -> ' + JSON.stringify(detail) : '')); }
}
function eq(a, b, name) { ok(JSON.stringify(a) === JSON.stringify(b), name, { got: a, want: b }); }
function group(t) { print('\n' + t); }

const NOW = Date.UTC(2026, 10, 30, 1, 5);          // Mon Nov 30 2026 01:05 UTC = Sun Nov 29 18:05 Mountain
const ago = (days) => new Date(NOW - days * L.DAY_MS).toISOString();

// ---------------------------------------------------------------- suggestions
group('Suggestions: validating what the box sends');
{
  let r = L.buildSuggestion({ text: '   ', by: 'Nate' }, NOW);
  ok(!r.ok && r.status === 400, 'empty text is refused');
  r = L.buildSuggestion({ text: 'x'.repeat(L.MAX_TEXT + 1) }, NOW);
  ok(!r.ok && r.status === 400 && /2001/.test(r.error), 'over-long text is refused and says how long it was', r.error);
  r = L.buildSuggestion({ text: 'x'.repeat(L.MAX_TEXT) }, NOW);
  ok(r.ok, 'text exactly at the limit is accepted');
  r = L.buildSuggestion({ text: '  Make the logo bigger\r\nplease \u0007 ', by: '  Nate   Treadwell ', page: 'index' }, NOW);
  ok(r.ok, 'a normal suggestion is accepted');
  eq(r.entry.text, 'Make the logo bigger\nplease', 'text is trimmed, line endings normalised, control characters removed');
  eq(r.entry.by, 'Nate Treadwell', 'name is trimmed and inner spaces collapsed');
  eq(r.entry.page, 'index', 'page is kept');
  eq(r.entry.at, new Date(NOW).toISOString(), 'timestamp is set by the server');
  ok(L.isSuggestionId(r.entry.id), 'id has the expected shape', r.entry.id);
  r = L.buildSuggestion({ text: 'hi', by: '', page: '../../etc/passwd' }, NOW);
  eq([r.entry.by, r.entry.page], ['someone', 'hub'], 'missing name becomes "someone"; a bad page becomes "hub"');
  r = L.buildSuggestion({ text: 'hi', by: 'n'.repeat(90) }, NOW);
  eq(r.entry.by.length, L.MAX_NAME, 'a very long name is cut to the limit');
  r = L.buildSuggestion(null, NOW);
  ok(!r.ok, 'a missing body is refused, not a crash');
  r = L.buildSuggestion({ text: { evil: 1 } }, NOW);
  ok(r.ok && r.entry.text === '[object Object]', 'a non-string text cannot break anything');
  const ids = {}; let clash = 0;
  for (let i = 0; i < 2000; i++) { const id = L.newId(NOW); if (ids[id]) clash++; ids[id] = 1; }
  ok(clash === 0, '2,000 ids made in the same millisecond are all different', clash);
  eq(L.creditLine({ suggestedBy: 'Nate', builtBy: 'Mike' }), 'Suggested by Nate, changed by Mike', 'a What\'s-new entry names who asked and who changed it');
  eq(L.creditLine({ suggestedBy: 'Nate', builtBy: 'Nate' }), 'Changed by Nate', 'one name when the same founder asked and changed it');
  eq(L.creditLine({ suggestedBy: 'Pat' }), 'Suggested by Pat', 'an entry with no builtBy still says who asked');
  eq(L.creditLine({}), '', 'and an entry with neither says nothing');
}

group('Suggestions: adding to the queue');
{
  const a = L.buildSuggestion({ text: 'one', by: 'Pat' }, NOW).entry;
  let r = L.addSuggestion([], a, NOW);
  eq(r.list.length, 1, 'first suggestion is added');
  const again = L.buildSuggestion({ text: 'one', by: 'Pat' }, NOW + 5000).entry;
  r = L.addSuggestion([a], again, NOW + 5000);
  ok(r.duplicate && r.duplicate.id === a.id && !r.list, 'same person + same text within 2 minutes is a double-click, not a second entry');
  r = L.addSuggestion([a], L.buildSuggestion({ text: 'one', by: 'Nate' }, NOW + 5000).entry, NOW + 5000);
  eq(r.list.length, 2, 'same text from a different person is kept');
  const later = L.buildSuggestion({ text: 'one', by: 'Pat' }, NOW + 10 * 60000).entry;
  r = L.addSuggestion([a], later, NOW + 10 * 60000);
  eq(r.list.length, 2, 'same person + same text ten minutes later is kept');
  const full = []; for (let i = 0; i < L.MAX_OPEN; i++) full.push({ id: 'fx' + i, by: 'x', text: 't' + i, at: ago(1) });
  r = L.addSuggestion(full, a, NOW);
  ok(r.full && !r.list, 'a full queue refuses the new one instead of silently dropping an old one');
  eq(full.length, L.MAX_OPEN, 'and the queue itself is untouched');
}

// ---------------------------------------------------------------- auto-clean
group('Auto-clean: which suggestions are finished');
{
  const cl = {
    entries: [
      { id: 'a', at: ago(1), title: 'Bigger logo', what: '...', resolves: ['fbuilt0001', 'fboth00001'] },
      { id: 'b', at: ago(2), title: 'No resolves field' },
      { id: 'c', title: 'No date, so not a real entry', resolves: ['fnodate001'] },
    ],
    declined: ['fdeclined01', 'fboth00001', 'fmovdecl01', 'not-an-id', 42, null],
    moved: ['fmoved0001', 'fboth00001', 'fmovdecl01', 'not-an-id', 7, null],
  };
  const m = L.closedMap(cl);
  eq(m.fbuilt0001, 'built', 'named in an entry\'s resolves -> built');
  eq(m.fdeclined01, 'declined', 'listed under declined -> declined');
  eq(m.fboth00001, 'built', 'in both -> built wins');
  eq(m.fmoved0001, 'moved', 'listed under moved -> moved');
  eq(m.fmovdecl01, 'moved', 'under declined and moved -> moved, so a moved message is never reported as passed on');
  eq(Object.keys(L.closedMap({ entries: [], moved: 'oops' })).length, 0, 'a malformed moved list closes nothing');
  ok(!('not-an-id' in m) && !('42' in m) && !('null' in m), 'things that are not suggestion ids are ignored');
  ok(!('fnodate001' in m), 'an entry with no date is not live, so it closes nothing');
  eq(Object.keys(L.closedMap(null)).length, 0, 'no changelog -> nothing is closed');
  eq(Object.keys(L.closedMap({ entries: 'oops', declined: 'oops' })).length, 0, 'a malformed changelog -> nothing is closed');

  const queue = [{ id: 'fbuilt0001', by: 'Nate', text: 'secret words' }, { id: 'fopen00001', by: 'Pat', text: 'keep me' }, { id: 'fdeclined01', by: 'Mike', text: 'no' }];
  const s = L.splitClosed(queue, m);
  eq(s.keep.map((f) => f.id), ['fopen00001'], 'only the open one stays in the queue');
  eq(s.removed.map((f) => f.id), ['fbuilt0001', 'fdeclined01'], 'the finished ones are removed');
  const rec = L.closedRecords(s.removed, m, 'T');
  eq(rec, [{ id: 'fbuilt0001', by: 'Nate', outcome: 'built', closedAt: 'T' }, { id: 'fdeclined01', by: 'Mike', outcome: 'declined', closedAt: 'T' }], 'the tally records who/when/outcome');
  ok(JSON.stringify(rec).indexOf('secret words') < 0, 'and never keeps the text of a cleared suggestion');
  eq(L.splitClosed(queue, { constructor: 'built', toString: 'built' }).removed.length, 0, 'odd keys in the map cannot remove anything by accident');
  eq(L.splitClosed([{ id: 'constructor' }], {}).removed.length, 0, 'an id like "constructor" is not treated as closed');
}

// ---------------------------------------------------------------- schedule
group('Schedule: Sunday 6 PM Mountain, in both halves of the year');
{
  const at = (y, mo, d, h, mi) => new Date(Date.UTC(y, mo - 1, d, h, mi));
  eq(L.localParts(at(2026, 7, 13, 0, 5)), { weekday: 'Sun', date: '2026-07-12', hour: 18, minute: 5 }, 'summer: Mon 00:05 UTC is Sun 18:05 Mountain (daylight time)');
  eq(L.localParts(at(2026, 11, 30, 1, 5)), { weekday: 'Sun', date: '2026-11-29', hour: 18, minute: 5 }, 'winter: Mon 01:05 UTC is Sun 18:05 Mountain (standard time)');
  eq(L.localParts(at(2026, 11, 29, 7, 0)).hour, 0, 'midnight is hour 0, never 24');

  ok(L.decide(at(2026, 7, 13, 0, 5), {}).send, 'summer, first slot (6 PM): sends');
  ok(L.decide(at(2026, 7, 13, 1, 5), {}).send, 'summer, second slot (7 PM): would send if the first had failed');
  ok(!L.decide(at(2026, 7, 13, 1, 5), { lastSent: '2026-07-12' }).send, 'summer, second slot after a good send: skips');
  ok(!L.decide(at(2026, 11, 30, 0, 5), {}).send, 'winter, first slot (5 PM): too early, skips');
  ok(L.decide(at(2026, 11, 30, 1, 5), {}).send, 'winter, second slot (6 PM): sends');
  ok(!L.decide(at(2026, 11, 26, 16, 0), {}).send, 'a Thursday morning: skips');
  ok(!L.decide(at(2026, 11, 29, 18, 0), {}).send, 'Sunday 11 AM Mountain: skips');
  ok(!L.decide(at(2026, 11, 30, 3, 5), {}).send, 'Sunday 8 PM Mountain: outside the window, skips');
  ok(L.decide(at(2026, 11, 30, 1, 5), { lastSent: '2026-11-22' }).send, 'last week\'s send does not block this week');
  ok(!L.decide(at(2026, 11, 30, 1, 5), { claim: { date: '2026-11-29', at: at(2026, 11, 30, 1, 4).toISOString() } }).send, 'another run claimed it a minute ago: skips');
  ok(L.decide(at(2026, 11, 30, 1, 35), { claim: { date: '2026-11-29', at: at(2026, 11, 30, 1, 4).toISOString() } }).send, 'a claim abandoned 31 minutes ago no longer blocks');

  // Walk every week for three years, firing both cron slots (with Hobby-plan jitter of up
  // to 59 minutes), and require exactly one send per week, always in the 6 PM hour.
  let weeks = 0, bad = [];
  const state = {};
  for (let t = Date.UTC(2026, 0, 5); t < Date.UTC(2029, 0, 1); t += 7 * L.DAY_MS) {   // Jan 5 2026 is a Monday
    weeks++;
    let sends = 0, hour = null;
    [0, 1].forEach(function (slot) {
      const jitter = (weeks * 7 + slot * 13) % 60;
      const when = new Date(t + slot * 3600000 + jitter * 60000);
      const d = L.decide(when, state);
      if (d.send) { sends++; hour = d.local.hour; state.lastSent = d.local.date; if (d.local.weekday !== 'Sun') bad.push('not sunday ' + when.toISOString()); }
    });
    if (sends !== 1 || hour !== 18) bad.push(new Date(t).toISOString().slice(0, 10) + ' sends=' + sends + ' hour=' + hour);
  }
  ok(bad.length === 0, 'three years of Sundays (' + weeks + ' weeks, across 6 clock changes): exactly one send each, always 6 PM', bad.slice(0, 5));

  // And if the first attempt fails in summer, the second slot picks it up.
  let retried = 0;
  for (let t = Date.UTC(2026, 5, 1); t < Date.UTC(2026, 8, 1); t += 7 * L.DAY_MS) {
    if (L.decide(new Date(t + 20 * 60000), {}).send && L.decide(new Date(t + 80 * 60000), {}).send) retried++;
  }
  ok(retried >= 12, 'summer weeks get a second chance an hour later if the first send fails', retried);
}

group('Recipients');
{
  eq(L.parseRecipients('a@x.com, B@y.org;c@z.io  d@w.co'), ['a@x.com', 'B@y.org', 'c@z.io', 'd@w.co'], 'commas, semicolons and spaces all separate addresses');
  eq(L.parseRecipients('a@x.com,A@X.COM, a@x.com'), ['a@x.com'], 'the same address twice (any case) is sent once');
  eq(L.parseRecipients('nope, a@b, @x.com, ok@fine.com, <x@y.com>'), ['ok@fine.com'], 'things that are not addresses are dropped');
  eq(L.parseRecipients(undefined), [], 'not set -> nobody');
}

// ---------------------------------------------------------------- the email
group('The email: a busy week');
const busy = {
  whatsnew: { entries: [
    { id: 'n1', at: ago(1), title: 'Suggest a change, from any page', what: 'A box at the bottom of every page.', suggestedBy: 'Nate', resolves: ['fbuilt0001'] },
    { id: 'n0', at: ago(40), title: 'ANCIENT FEATURE', what: 'too old to mention' },
  ] },
  roadmap: {
    now: [{ id: 'outline', own: 'Pat', t: 'Outline a deliverable' }],
    next: [{ id: 'process', own: 'All three', t: 'Develop the process' }, { id: 'sandbox', own: 'All three', t: 'Put together the sandbox offer' }],
  },
  progress: {
    items: { outline: { status: 'progress', by: 'Pat', at: ago(2) }, process: { status: 'blocked', by: 'Nate', at: ago(30) }, ghost: { status: 'done', by: 'x', at: ago(1) } },
    messages: [
      { by: 'Pat', at: ago(2), text: 'Outline draft is coming along, aiming for Friday.' },
      { by: 'Nate <script>alert(1)</script>', at: ago(3), text: 'Tom & Jerry\'s "deal" <b>closed</b>' },
      { by: 'Nate', at: ago(30), text: 'STALE POST' },
    ],
  },
  meetings: { meetings: [
    { id: 'm1', at: ago(3), date: '2026-11-26', title: 'Weekly sync', disc: 'Talked through the deliverable outline and next steps for the sandbox partner.', decisions: ['Pat owns the outline', 'Price the sandbox small'], actionItems: [{ owner: 'Pat', item: 'Send outline draft' }, { owner: 'Nate', item: 'List three sandbox candidates' }, { item: 'Unowned thing' }], source: 'ai', by: 'Mike' },
    { id: 'm2', date: '2026-11-25', title: '', disc: '', prog: 'Typed in by hand: agreed on the name.', decisions: [], actionItems: [], source: 'manual', by: 'Mike' },
    { id: 'm0', at: ago(20), date: '2026-11-09', title: 'STALE MEETING', disc: 'old' },
  ] },
  files: [
    { pathname: 'Beam Deck v2-AbCdEfGhIjKlMnOpQrStUvWx.pptx', uploadedAt: ago(1), size: 1 },
    { pathname: 'folder/Business case-ZyXwVuTsRqPoNmLkJiHgFeDc.pdf', uploadedAt: ago(4), size: 1 },
    { pathname: 'STALE-AbCdEfGhIjKlMnOpQrStUvWx.pdf', uploadedAt: ago(20), size: 1 },
  ],
  open: [{ id: 'fopen00001' }, { id: 'fopen00002' }],
  closed: { closed: [{ id: 'fbuilt0001', by: 'Nate', outcome: 'built', closedAt: ago(1) }, { id: 'fdeclined01', by: 'Pat', outcome: 'declined', closedAt: ago(2) }, { id: 'fold000001', by: 'x', outcome: 'built', closedAt: ago(30) }] },
};
{
  const c = L.compose(busy, NOW);
  eq(c.counts, { meetings: 2, files: 2, posts: 2, roadmapUpdates: 1, features: 1, suggested: 0, openSuggestions: 2, built: 1, declined: 1, movedToBoard: 0, quiet: false }, 'counts are right, and only this week\'s items are counted');
  eq(c.subject, 'Beam · our week in the hub (Nov 23 – Nov 29)', 'subject names the week in Mountain dates');
  const h = c.html;
  ok(!/undefined|NaN|\[object Object\]|null/.test(h), 'no "undefined", "NaN", "null" or "[object Object]" anywhere in the email');
  ok(h.indexOf('<script>') < 0 && h.indexOf('&lt;script&gt;alert(1)&lt;/script&gt;') > 0, 'anything a person typed is escaped, so it can never run as code');
  ok(h.indexOf('Tom &amp; Jerry&#39;s &quot;deal&quot; &lt;b&gt;closed&lt;/b&gt;') > 0, 'quotes, ampersands and tags in a post show as typed');
  ok(!/STALE|ANCIENT/.test(h), 'nothing older than a week appears');
  ok(h.indexOf('Beam Deck v2.pptx') > 0 && h.indexOf('Business case.pdf') > 0 && h.indexOf('AbCdEfGh') < 0, 'file names are shown clean, without the storage suffix');
  ok(h.indexOf('In the folder folder.') > 0 && h.split('In the folder ').length === 2, 'a file in a folder says which folder, and a loose file says nothing');
  ok(h.indexOf('3 files in the Library in all') > 0, 'the Library total is shown');
  ok(h.indexOf('Where we stand') > 0 && h.indexOf('Outline a deliverable') > 0 && h.indexOf('In progress') > 0 && h.indexOf('updated by Pat on Nov 27') > 0, 'roadmap shows each step, its status, and this week\'s update');
  ok(h.indexOf('Blocked') > 0 && h.indexOf('updated by Nate') < 0, 'a status changed weeks ago still shows, without claiming it moved this week');
  ok(h.indexOf('Put together the sandbox offer') > 0 && h.indexOf('Not started') > 0, 'a step nobody has touched shows as Not started');
  ok(h.indexOf('ghost') < 0, 'a status for a step that is no longer on the roadmap is ignored');
  ok(h.indexOf('Weekly sync') > 0 && h.indexOf('Thu, Nov 26') > 0, 'meeting shows its title and its own date');
  ok(h.indexOf('Pat owns the outline') > 0 && h.indexOf('List three sandbox candidates') > 0, 'decisions and action items are included');
  ok(h.indexOf('Unassigned') > 0, 'an action item with no owner is labelled Unassigned');
  ok(h.indexOf('Typed in by hand: agreed on the name.') > 0 && h.indexOf('Wed, Nov 25') > 0, 'a hand-typed meeting with no title and no log time is still included, by its date');
  ok(h.indexOf('Suggested by Nate') > 0, 'a new feature credits who suggested it');
  ok(h.indexOf('2 suggestions open in the queue on Our RoadMap, 1 built this week and 1 passed on.') > 0, 'the suggestions line is right');
  ok(h.indexOf(L.SITE + '/guide.html') > 0, 'the button links to the hub');
  const opens = (h.match(/<table/g) || []).length, closes = (h.match(/<\/table>/g) || []).length;
  eq(opens, closes, 'every table that opens also closes (' + opens + ')');
  eq((h.match(/<tr/g) || []).length, (h.match(/<\/tr>/g) || []).length, 'every row that opens also closes');
  eq((h.match(/<td/g) || []).length, (h.match(/<\/td>/g) || []).length, 'every cell that opens also closes');
  eq((h.match(/<div/g) || []).length, (h.match(/<\/div>/g) || []).length, 'every div that opens also closes');
  ok(h.length < 60000, 'small enough that Gmail will not clip it (' + h.length + ' bytes)');
  const t = c.text;
  ok(/WHERE WE STAND/.test(t) && /MEETINGS LOGGED/.test(t) && /NEW IN THE LIBRARY/.test(t) && /ON THE BOARD/.test(t) && /NEW IN THE HUB/.test(t) && /SUGGESTIONS/.test(t), 'the plain-text version has every section');
  ok(/- Business case\.pdf \(in the folder folder, added /.test(t) && /- Beam Deck v2\.pptx \(added /.test(t), 'and it names the folder a file is in');
  ok(!/undefined|NaN|\[object Object\]|<\/?(table|tr|td|div|span|br|a )|style=|&amp;|&middot;/.test(t), 'the plain-text version has no junk and none of the HTML template leaks into it');
  ok(t.indexOf('Tom & Jerry\'s "deal" <b>closed</b>') > 0, 'and it shows what people typed exactly as typed');
  if (typeof writeFile === 'function' && typeof PREVIEW_OUT === 'string') writeFile(PREVIEW_OUT, h);
}

group('The email: edge cases');
{
  let c = L.compose({ roadmap: busy.roadmap, whatsnew: { entries: [] }, files: [] }, NOW);
  ok(c.counts.quiet, 'a week with no activity is recognised as quiet');
  ok(/a quiet week/.test(c.subject), 'and the subject says so');
  ok(c.html.indexOf('A quiet week in the hub. Here is where things stand.') > 0 && c.html.indexOf('Where we stand') > 0, 'a quiet week still shows where the roadmap stands');
  ok(c.html.indexOf('Meetings logged') < 0 && c.html.indexOf('New in the Library') < 0 && c.html.indexOf('>Suggestions<') < 0, 'and leaves out the empty sections');
  ok(!/undefined|NaN|\[object Object\]/.test(c.html + c.text), 'no junk in a quiet email');

  c = L.compose({}, NOW);
  ok(c.html.length > 500 && !/undefined|NaN/.test(c.html), 'even with nothing at all, composing does not crash');

  c = L.compose(Object.assign({}, busy, { files: null }), NOW);
  eq(c.counts.files, null, 'if the Library cannot be read, the count is "unknown", not a made-up zero');
  ok(c.html.indexOf('New in the Library') < 0 && c.html.indexOf('–</div>') > 0, 'and the email shows a dash there');

  const many = { roadmap: busy.roadmap, progress: { messages: [] }, meetings: { meetings: [] }, files: [] };
  for (let i = 0; i < 30; i++) {
    many.progress.messages.push({ by: 'P', at: ago(1), text: 'post ' + i + ' ' + 'word '.repeat(200) });
    many.meetings.meetings.push({ at: ago(1), date: '2026-11-28', title: 'M' + i, disc: 'd '.repeat(500), decisions: new Array(20).fill('a decision'), actionItems: new Array(20).fill({ owner: 'Pat', item: 'do it' }) });
    many.files.push({ pathname: 'f' + i + '.pdf', uploadedAt: ago(1) });
  }
  c = L.compose(many, NOW);
  ok(c.html.indexOf('+ 25 more on Meeting Minutes') > 0 && c.html.indexOf('+ 22 more on the Message Board') > 0 && c.html.indexOf('+ 18 more on Our Library') > 0, 'a very busy week is capped, and says how many more there are');
  ok(c.html.indexOf('+ 15 more') > 0 && c.html.indexOf('+ 12 more') > 0, 'long decision and action lists are capped too');
  ok(c.html.length < 100000, 'even a huge week stays under Gmail\'s clipping size (' + c.html.length + ' bytes)');
}

group('The email: wording');
{
  const c = L.compose(Object.assign({}, busy, { progress: { items: { outline: { status: 'done', by: 'someone', at: ago(2) }, process: { status: 'progress', at: ago(1) } }, messages: [] } }), NOW);
  ok(c.html.indexOf('Pat · updated Nov 27') > 0 && c.html.indexOf('updated Nov 28') > 0, 'a status changed by someone who gave no name reads "updated Nov 27"');
  ok(!/by someone/i.test(c.html + c.text), 'and never "updated by someone"');
}

group('Test data stays out of the email');
{
  ok(L.isTestEntry({ by: 'Claude (testing)' }) && L.isTestEntry({ by: '<b>Claude</b> (Testing) ' }), 'a name ending in "(testing)" marks test data');
  ok(!L.isTestEntry({ by: 'Nate' }) && !L.isTestEntry({ by: 'testing Nate' }) && !L.isTestEntry({ by: '(testing) Nate' }) && !L.isTestEntry({}) && !L.isTestEntry(null), 'ordinary names are never mistaken for test data');
  const rec = L.closedRecords([{ id: 'ftest00001', by: 'Claude (testing)', text: 'x' }, { id: 'freal00001', by: 'Nate', text: 'y' }], { ftest00001: 'declined', freal00001: 'built' }, 'T');
  eq(rec, [{ id: 'ftest00001', by: 'Claude (testing)', outcome: 'declined', closedAt: 'T', test: true }, { id: 'freal00001', by: 'Nate', outcome: 'built', closedAt: 'T' }], 'a cleared test suggestion is tallied like any other, flagged as a test');
  const d = Object.assign({}, busy, {
    open: [{ id: 'fopen00001', by: 'Pat' }, { id: 'ftest00002', by: 'Claude (testing)' }, { id: 'ftest00003', by: 'Claude (testing)' }],
    closed: { closed: [{ id: 'fbuilt0001', by: 'Nate', outcome: 'built', closedAt: ago(1) }, { id: 'ftest00001', by: 'Claude (testing)', outcome: 'declined', closedAt: ago(1), test: true }] },
  });
  let c = L.compose(d, NOW);
  eq([c.counts.openSuggestions, c.counts.built, c.counts.declined], [1, 1, 0], 'the email counts only real suggestions');
  ok(c.html.indexOf('1 suggestion open in the queue on Our RoadMap and 1 built this week.') > 0 && c.html.indexOf('passed on') < 0, 'and its wording reflects only the real ones');
  c = L.compose(d, NOW, { includeTests: true });
  eq([c.counts.openSuggestions, c.counts.built, c.counts.declined], [3, 1, 1], 'the preview can count test data on request, to check the pipeline end to end');
  c = L.compose(Object.assign({}, d, { open: [{ id: 'ftest00002', by: 'Claude (testing)' }], closed: { closed: [{ id: 'ftest00001', by: 'x', outcome: 'declined', closedAt: ago(1), test: true }] }, whatsnew: { entries: [] }, meetings: null, files: [], progress: null }), NOW);
  ok(c.counts.quiet && c.html.indexOf('>Suggestions<') < 0, 'a week with nothing but test activity is still a quiet week');
}

group('A message moved to the board is not a suggestion passed on');
{
  const d = Object.assign({}, busy, { closed: { closed: [{ id: 'fmoved0001', by: 'Pat', outcome: 'moved', closedAt: ago(1) }, { id: 'fmoved0002', by: 'Pat', outcome: 'moved', closedAt: ago(1) }, { id: 'fmoved0003', by: 'Pat', outcome: 'moved', closedAt: ago(30) }] } });
  let c = L.compose(d, NOW);
  eq([c.counts.built, c.counts.declined, c.counts.movedToBoard], [0, 0, 2], 'it is counted by itself, and only for this week');
  ok(c.html.indexOf('2 suggestions open in the queue on Our RoadMap and 2 moved to the Message Board.') > 0 && c.html.indexOf('passed on') < 0, 'the email says where they went, and does not say passed on');
  ok(c.text.indexOf('2 suggestions open in the queue on Our RoadMap and 2 moved to the Message Board.') > 0, 'the plain-text email says the same');
  c = L.compose(Object.assign({}, d, { open: [], whatsnew: { entries: [] }, meetings: null, files: [], progress: null }), NOW);
  ok(!c.counts.quiet && c.html.indexOf('2 moved to the Message Board.') > 0, 'a week with nothing else in it still says so');
  c = L.compose(Object.assign({}, d, { closed: { closed: [{ id: 'ftest00009', by: 'Claude (testing)', outcome: 'moved', closedAt: ago(1), test: true }] } }), NOW);
  eq(c.counts.movedToBoard, 0, 'test data is left out, as everywhere else');
}

// ---------------------------------------------------------------- suggestion alerts
group('Suggestion alerts: which ones get emailed, and when');
{
  const iso = (msAgo) => new Date(NOW - msAgo).toISOString();
  const mk = (id, ageMs, extra) => Object.assign({ id: id, by: 'Nate', at: iso(ageMs), text: 't ' + id, page: 'guide' }, extra || {});
  const MIN = 60000;

  eq(L.buildSuggestion({ text: 'TEST', by: 'Claude (testing)', quiet: true }, NOW).entry.mailed, 'skip', 'a load test can ask to email nobody');
  ok(!('mailed' in L.buildSuggestion({ text: 'real', by: 'Nate', quiet: true }, NOW).entry), 'a real suggestion cannot: it always alerts');
  ok(!('mailed' in L.buildSuggestion({ text: 'TEST', by: 'Claude (testing)' }, NOW).entry), 'a test that does not ask to be quiet alerts too');

  const fresh = mk('fnew0000001', 0);
  eq(L.pickForAlert([fresh], NOW, 'fnew0000001'), ['fnew0000001'], 'the suggestion just sent is picked');
  eq(L.pickForAlert([fresh], NOW), [], 'a read does not pick one sent seconds ago (the submit itself is emailing it)');
  eq(L.pickForAlert([mk('fold0000001', 2 * MIN)], NOW), ['fold0000001'], 'a read picks one that has waited two minutes unmailed');
  eq(L.pickForAlert([mk('fold0000001', 2 * MIN), fresh], NOW, 'fnew0000001'), ['fold0000001', 'fnew0000001'], 'a new suggestion takes any older waiting ones along in the same email');
  eq(L.pickForAlert([mk('fdone000001', 2 * MIN, { mailed: iso(MIN) }), mk('fskip000001', 2 * MIN, { mailed: 'skip' })], NOW), [], 'ones already mailed, and quiet tests, are never picked again');
  eq(L.pickForAlert([mk('fbusy000001', 2 * MIN, { mailClaim: iso(MIN) })], NOW), [], 'one that another request is sending right now is left alone');
  eq(L.pickForAlert([mk('fstuck00001', 20 * MIN, { mailClaim: iso(6 * MIN) })], NOW), ['fstuck00001'], 'a send that never finished is retried after five minutes');
  eq(L.pickForAlert([], NOW), [], 'an empty queue picks nothing');

  const six = [1, 2, 3, 4, 5, 6].map((i) => mk('fsent00000' + i, 9 * MIN, { mailed: iso(i * MIN) }));
  eq(L.pickForAlert(six.concat([fresh]), NOW, 'fnew0000001'), [], 'after six alert emails in ten minutes, the next one is held');
  const oneEmail = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => mk('fbat00000' + i, 9 * MIN, { mailed: iso(MIN) }));
  eq(L.pickForAlert(oneEmail.concat([fresh]), NOW, 'fnew0000001'), ['fnew0000001'], 'eight suggestions that went out together in ONE email count as one');
  const earlier = [1, 2, 3, 4, 5, 6].map((i) => mk('fago00000' + i, 30 * MIN, { mailed: iso(11 * MIN + i * 1000) }));
  eq(L.pickForAlert(earlier.concat([fresh]), NOW, 'fnew0000001'), ['fnew0000001'], 'and once the ten minutes have passed, it goes out');

  const list = [mk('fa000000001', 0), mk('fb000000001', 0), mk('fc000000001', 0, { mailed: 'skip' })];
  const claimed = L.claimForAlert(list, ['fa000000001'], 'CLAIM');
  eq([claimed[0].mailClaim, 'mailClaim' in claimed[1], 'mailClaim' in list[0]], ['CLAIM', false, false], 'claiming marks only the chosen ones, and does not alter the stored list in place');
  let m = L.markAlerted(claimed, ['fa000000001', 'fc000000001', 'fgone000001'], 'SENT');
  eq([m.changed, m.list[0].mailed, 'mailClaim' in m.list[0], 'mailed' in m.list[1], m.list[2].mailed], [true, 'SENT', false, false, 'skip'], 'marking records the send, clears the claim, and leaves the others alone');
  m = L.markAlerted(m.list, ['fa000000001'], 'AGAIN');
  eq([m.changed, m.list[0].mailed], [false, 'SENT'], 'marking twice changes nothing');
  eq(L.publicEntry(Object.assign({}, list[0], { mailed: 'x', mailClaim: 'y' })), { id: 'fa000000001', by: 'Nate', at: list[0].at, text: 't fa000000001', page: 'guide' }, 'a browser is given the suggestion without the private marks');
}

group('Suggestion alerts: the email');
{
  const one = { id: 'fmwxr2cj7t3333a', by: 'Nate', at: ago(0), text: 'On the Vision page, change the tagline.\nSecond line <b>bold</b> & "quoted"', page: 'index', mailClaim: 'x' };
  let a = L.composeAlert([one], 3, NOW);
  ok(a.subject.indexOf('Suggestion from Nate: On the Vision page, change the tagline.') === 0 && a.subject.indexOf('\n') < 0 && a.subject.length < 100, 'the subject says who and what, on one line', a.subject);
  ok(a.html.indexOf('Nate suggested a change') > 0 && a.html.indexOf('on Our Vision') > 0, 'the email names who sent it and which page they were on');
  ok(a.html.indexOf('Nov 29, 6:05 PM MT') > 0 && a.text.indexOf('Nov 29, 6:05 PM MT') > 0, 'and when, in Mountain time, written the same way on every engine');
  ok(a.html.indexOf('change the tagline.<br>Second line &lt;b&gt;bold&lt;/b&gt; &amp; &quot;quoted&quot;') > 0, 'the suggestion is shown in full, line breaks kept');
  ok(a.html.indexOf('<b>bold</b>') < 0, 'and anything typed is escaped, so it cannot run as code');
  ok(a.html.indexOf('Ref fmwxr2cj7t3333a') > 0, 'it carries the reference Mike gives Claude to act on it');
  ok(a.html.indexOf('3 suggestions open in the queue.') > 0 && a.html.indexOf(L.SITE + '/progress.html#suggestions') > 0, 'it says how many are open and links to the queue');
  ok(!/undefined|NaN|\[object Object\]|mailClaim/.test(a.html + a.text + a.subject), 'no junk, and no private marks, anywhere in it');
  eq((a.html.match(/<table/g) || []).length, (a.html.match(/<\/table>/g) || []).length, 'every table that opens also closes');
  eq((a.html.match(/<div/g) || []).length, (a.html.match(/<\/div>/g) || []).length, 'every div that opens also closes');
  ok(a.text.indexOf('Second line <b>bold</b> & "quoted"') > 0 && a.text.indexOf('Ref fmwxr2cj7t3333a') > 0 && a.text.indexOf('<td') < 0, 'the plain-text version has the words as typed and none of the template');

  a = L.composeAlert([{ id: 'fb00000002', by: 'Pat', at: ago(0), text: 'Second, newer', page: 'guide' }, { id: 'fa00000001', by: 'Nate', at: ago(1), text: 'First, older', page: 'meetings' }, { id: 'fc00000003', by: 'Mike', at: ago(0.5), text: 'Middle', page: 'progress' }], 5, NOW);
  eq(a.subject, '3 suggestions waiting in the hub', 'several waiting ones go in one email with a plain subject');
  ok(a.html.indexOf('3 suggestions are waiting') > 0 && a.html.indexOf('First, older') < a.html.indexOf('Middle') && a.html.indexOf('Middle') < a.html.indexOf('Second, newer'), 'listed oldest first');
  ok(a.html.indexOf('on Meeting Minutes') > 0 && a.html.indexOf('on Our RoadMap') > 0 && a.html.indexOf('on Guide') > 0, 'each with its own page');

  a = L.composeAlert([{ id: 'ft00000001', by: 'Claude (testing)', at: ago(0), text: 'TEST', page: 'nowhere' }], 1, NOW);
  ok(a.subject.indexOf('[Test] Suggestion from Claude (testing): TEST') === 0, 'a test suggestion is marked [Test] in the subject', a.subject);
  ok(a.html.indexOf('on The hub') > 0 && a.html.indexOf('1 suggestion open in the queue.') > 0, 'an unknown page reads as "The hub"; one open reads as singular');
  a = L.composeAlert([{ id: 'fs00000001', by: 'someone', at: ago(0), text: 'anon', page: 'guide' }], 1, NOW);
  ok(a.subject === 'Suggestion from Someone: anon' && a.html.indexOf('Someone suggested a change') > 0, 'a suggestion with no name reads naturally');
  ok(a.html.length < 6000, 'a short email (' + a.html.length + ' bytes)');
}

// ---------------------------------------------------------------- activity alerts
group('Activity alerts: when Mike is emailed');
{
  const names = L.adminNames('');
  eq(names, ['mike', 'michael'], 'by default, "Mike" and "Michael" are recognised as Mike');
  ok(L.isAdminName('Mike', names) && L.isAdminName('  michael FitzGerald', names) && L.isAdminName('MIKE F', names), 'however he typed his name');
  ok(!L.isAdminName('Nate', names) && !L.isAdminName('Pat Michael', names) && !L.isAdminName('Mikey', names) && !L.isAdminName('', names) && !L.isAdminName(null, names), 'and nobody else is mistaken for him');
  eq(L.adminNames('Michael; mf,  Boss'), ['michael', 'mf', 'boss'], 'the list can be changed with a setting');

  const opts = { admins: names, mailReady: true };
  const t = (minsAgo) => new Date(NOW - minsAgo * 60000).toISOString();
  const post = (by, minsAgo, text) => ({ t: t(minsAgo), by: by, text: text || 'x' });

  let d = L.decideActivity({}, 'posts', [post('Nate', 600)], NOW, opts);
  eq([d.status, d.next.seen.posts, 'pending' in d], ['init', t(1), false], 'first look, only old items: start watching from a minute ago and email nothing');
  d = L.decideActivity(null, 'posts', [post('Nate', 600, 'old'), post('Pat', 0.1, 'just now')], NOW, opts);
  eq([d.status, d.pending.map((x) => x.text)], ['send', ['just now']], 'first look caused by a brand-new item: that item is news, the old one is not');
  ok(d.next.seen.posts === t(1), 'and the starting point is stored either way');

  const base = { seen: { posts: t(30), files: t(30) }, sent: [], claim: {} };
  d = L.decideActivity(base, 'posts', [post('Nate', 60)], NOW, opts);
  eq([d.status, 'next' in d], ['none', false], 'nothing newer than what Mike was told: nothing to do, nothing to store');
  d = L.decideActivity(base, 'posts', [post('Pat', 2, 'newer'), post('Nate', 60, 'old'), post('Nate', 5, 'new one')], NOW, opts);
  eq([d.status, d.pending.map((x) => x.text), d.advanceTo, d.next.claim.posts], ['send', ['new one', 'newer'], t(2), new Date(NOW).toISOString()], 'new items from others: email them oldest first, and claim the send');
  d = L.decideActivity(base, 'posts', [post('Mike', 5), post('michael f', 2)], NOW, opts);
  eq([d.status, d.next.seen.posts, 'pending' in d], ['self', t(2), false], 'only Mike\'s own actions: move on without an email');
  d = L.decideActivity(base, 'posts', [post('Mike', 5, 'mine'), post('Nate', 2, 'theirs')], NOW, opts);
  eq([d.status, d.pending.map((x) => x.text), d.advanceTo], ['send', ['theirs'], t(2)], 'a mix: only the others\' items go in the email');
  d = L.decideActivity(base, 'posts', [post('Nate', 5)], NOW, { admins: names, mailReady: false });
  eq([d.status, 'next' in d], ['off', false], 'email not set up yet: nothing is sent and the item stays pending for later');
  d = L.decideActivity(Object.assign({}, base, { sent: [t(1), t(2), t(3), t(4), t(5), t(6)] }), 'posts', [post('Nate', 0.5)], NOW, opts);
  eq(d.status, 'held', 'six alert emails in ten minutes: the next one is held');
  d = L.decideActivity(Object.assign({}, base, { sent: [t(11), t(12), t(13), t(14), t(15), t(16)] }), 'posts', [post('Nate', 0.5)], NOW, opts);
  eq(d.status, 'send', 'once those are more than ten minutes old, it goes');
  d = L.decideActivity(Object.assign({}, base, { claim: { posts: t(1) } }), 'posts', [post('Nate', 0.5)], NOW, opts);
  eq(d.status, 'busy', 'another request is sending this kind right now: leave it alone');
  d = L.decideActivity(Object.assign({}, base, { claim: { posts: t(6) } }), 'posts', [post('Nate', 0.5)], NOW, opts);
  eq(d.status, 'send', 'a send that never finished is retried after five minutes');
  d = L.decideActivity(Object.assign({}, base, { claim: { files: t(1) } }), 'posts', [post('Nate', 0.5)], NOW, opts);
  eq(d.status, 'send', 'a send in progress for one kind does not block another kind');
  ok(!('posts' in base.claim) && base.seen.posts === t(30) && base.sent.length === 0, 'deciding never alters the stored state in place');

  const claimed = L.decideActivity(base, 'posts', [post('Nate', 2)], NOW, opts).next;
  const after = L.finishActivity(claimed, 'posts', t(2), NOW);
  eq([after.seen.posts, after.seen.files, 'posts' in after.claim, after.sent.length], [t(2), t(30), false, 1], 'after sending: "told up to" moves forward, the claim is dropped, the send is noted, other kinds untouched');
  eq(L.decideActivity(after, 'posts', [post('Nate', 2)], NOW, opts).status, 'none', 'and the same item is never news twice');
  eq(L.finishActivity(after, 'posts', t(20), NOW).seen.posts, t(2), '"told up to" never moves backwards');
  eq(L.finishActivity(after, 'posts', t(2), NOW).sent.length, 1, 'being told twice that the same email went out counts as one email, not two');
  d = L.decideActivity(Object.assign({}, base, { sent: [t(1), t(2), t(3), t(4), t(5), t(6)] }), 'posts', [post('Nate', 0.5)], NOW, { admins: names, mailReady: true, noLimit: true });
  eq(d.status, 'send', 'the flood brake does not apply to a collector that comes by on a schedule');

  const read = L.activityItems.posts({ messages: [{ by: 'Nate', at: t(1), text: 'hi' }] });
  eq([read.length, read[0].t, read[0].by, read[0].text, L.isPostId(read[0].id), read[0].topic === read[0].id, Object.keys(read[0]).sort()], [1, t(1), 'Nate', 'hi', true, true, ['by', 'id', 't', 'text', 'topic']], 'board posts are read into the common shape, each with its id and the topic it is in');
  eq(L.activityItems.statuses({ items: { outline: { status: 'done', by: 'Pat', at: t(1) } } }), [{ t: t(1), by: 'Pat', id: 'outline', status: 'done' }], 'so are roadmap statuses');
  const mi = L.activityItems.meetings([{ at: t(1), by: 'Pat', title: 'T', date: '2026-11-26', disc: 'd', prog: '', decisions: ['a', 'b'], actionItems: [{}] }])[0];
  eq([mi.t, mi.by, mi.title, mi.decisions, mi.actions], [t(1), 'Pat', 'T', 2, 1], 'and meetings, with how many decisions and action items');
  eq(L.activityItems.files([{ pathname: 'Deck-AbCdEfGhIjKlMnOpQrStUvWx.pptx', uploadedAt: new Date(NOW), size: 10 }], 'Nate'), [{ t: new Date(NOW).toISOString(), by: 'Nate', name: 'Deck.pptx', size: 10 }], 'and Library files, with their clean names');
  eq(L.activityItems.files([{ pathname: 'Visuals for our principles/Deck-AbCdEfGhIjKlMnOpQrStUvWx.pptx', uploadedAt: new Date(NOW), size: 10 }], 'Nate'), [{ t: new Date(NOW).toISOString(), by: 'Nate', name: 'Deck.pptx', size: 10, folder: 'Visuals for our principles' }], 'a file in a folder says which folder');
  eq(L.roadmapTitles({ now: [{ id: 'outline', t: 'Outline a deliverable' }], next: [{ id: 'x' }] }), { outline: 'Outline a deliverable', x: 'x' }, 'roadmap step titles are looked up by id');
  eq([L.fmtSize(900), L.fmtSize(5000), L.fmtSize(2202009), L.fmtSize(undefined)], ['900 B', '5 KB', '2.1 MB', ''], 'file sizes read naturally');
}

group('Activity alerts: the emails');
{
  const t0 = new Date(NOW).toISOString();
  const all = [];
  let a = L.composeActivity('posts', [{ t: t0, by: 'Nate', text: 'Deck is ready.\nPlease <b>review</b> & comment' }]); all.push(a);
  eq(a.subject, 'Nate posted on the board: Deck is ready. Please <b>review</b> & comment', 'a board post: the subject says who and what');
  ok(a.html.indexOf('Deck is ready.<br>Please &lt;b&gt;review&lt;/b&gt; &amp; comment') > 0 && a.html.indexOf('<b>review</b>') < 0, 'the post is shown in full, line breaks kept, and escaped');
  ok(a.html.indexOf('Nov 29, 6:05 PM MT') > 0 && a.html.indexOf(L.SITE + '/board.html') > 0 && a.html.indexOf('Open the board') > 0, 'with the time in Mountain and a button to the Message Board');

  a = L.composeActivity('statuses', [{ t: t0, by: 'Pat', id: 'outline', status: 'done' }], { titles: { outline: 'Outline a deliverable' } }); all.push(a);
  eq(a.subject, 'Pat moved "Outline a deliverable" to Done', 'a roadmap change: the subject says who moved what to which status');
  ok(a.text.indexOf('Outline a deliverable is now Done') > 0 && a.html.indexOf('Roadmap update') > 0 && a.html.indexOf('Open the roadmap') > 0, 'and the email says the same');
  eq(L.composeActivity('statuses', [{ t: t0, by: 'Pat', id: 'gone', status: 'weird' }], {}).subject, 'Pat moved "gone" to weird', 'an unknown step or status still produces a readable email');

  a = L.composeActivity('meetings', [{ t: t0, by: 'Pat', title: 'Weekly sync', date: '2026-11-26', disc: 'We covered the outline.', prog: '', decisions: 2, actions: 1 }]); all.push(a);
  eq(a.subject, 'Pat logged a meeting: Weekly sync', 'a meeting: the subject says who logged which meeting');
  ok(a.text.indexOf('Weekly sync (Thu, Nov 26)') > 0 && a.text.indexOf('We covered the outline.') > 0 && a.text.indexOf('2 decisions, 1 action item') > 0, 'with its date, the gist, and how many decisions and action items');
  ok(a.html.indexOf('Open Meeting Minutes') > 0 && a.html.indexOf(L.SITE + '/meetings.html') > 0, 'and a button to Meeting Minutes');
  eq(L.composeActivity('meetings', [{ t: t0, by: 'someone', title: '', date: '', disc: '', prog: 'typed', decisions: 0, actions: 0 }]).subject, 'Someone logged a meeting: Meeting', 'a bare hand-typed meeting with no name still reads naturally');

  a = L.composeActivity('files', [{ t: t0, by: 'Nate', name: 'Beam Deck v2.pptx', size: 2202009 }]); all.push(a);
  eq(a.subject, 'New file in the Library: Beam Deck v2.pptx', 'an upload: the subject names the file');
  ok(a.text.indexOf('Beam Deck v2.pptx (2.1 MB)') > 0 && a.text.indexOf('Nate') > 0 && a.html.indexOf('Open the Library') > 0, 'with its size, who uploaded it when known, and a button to the Library');
  a = L.composeActivity('files', [{ t: t0, by: '', name: 'a.pdf', size: 10 }, { t: t0, by: '', name: 'b.pdf', size: 20 }]); all.push(a);
  eq(a.subject, '2 new files in the Library', 'several files uploaded together arrive as one email');
  ok(a.text.indexOf('a.pdf') > 0 && a.text.indexOf('b.pdf') > 0 && a.text.indexOf('Someone') < 0, 'listing each, and not inventing an uploader when it is not known');
  a = L.composeActivity('files', [{ t: t0, by: 'Nate', name: 'Picture 1.png', size: 10, folder: 'Visuals for our principles' }]); all.push(a);
  eq(a.subject, 'New file in the Library: Picture 1.png', 'one file in a folder: the subject still names the file');
  ok(a.text.indexOf('(In the folder Visuals for our principles.)') > 0 && a.html.indexOf('In the folder Visuals for our principles.') > 0, 'and the email says which folder it is in');
  a = L.composeActivity('files', [1, 2, 3].map((i) => ({ t: t0, by: 'Nate', name: 'Picture ' + i + '.png', size: 10, folder: 'Visuals for our principles' }))); all.push(a);
  eq(a.subject, '3 new files in the Library, in the folder Visuals for our principles', 'a folder dropped in one go: one email, and the subject names the folder');
  ok(['Picture 1.png', 'Picture 2.png', 'Picture 3.png'].every((n) => a.text.indexOf(n) > 0), 'listing every file in it');
  a = L.composeActivity('files', [{ t: t0, by: '', name: 'a.png', size: 1, folder: 'One' }, { t: t0, by: '', name: 'b.png', size: 1, folder: 'Two' }, { t: t0, by: '', name: 'c.png', size: 1 }]); all.push(a);
  eq(a.subject, '3 new files in the Library', 'files in different folders: the subject names no folder');
  ok(a.text.indexOf('(In the folder One.)') > 0 && a.text.indexOf('(In the folder Two.)') > 0 && a.text.split('In the folder ').length === 3, 'each file says its own folder, and a loose file says nothing');
  a = L.composeActivity('files', [{ t: t0, by: 'Nate', name: 'x.png', size: 1, folder: '<b>Bold & co</b>' }]); all.push(a);
  ok(a.html.indexOf('<b>Bold') < 0 && a.html.indexOf('&lt;b&gt;Bold &amp; co') > 0, 'a folder name is escaped in the email like any other text');

  const many = [];
  for (let i = 0; i < 25; i++) many.push({ t: new Date(NOW - (25 - i) * 1000).toISOString(), by: 'Nate', text: 'post number ' + i + '.' });
  a = L.composeActivity('posts', many); all.push(a);
  eq(a.subject, '25 new posts on the board', 'a backlog arrives as one email');
  ok(a.html.indexOf('Showing the latest 10 of 25.') > 0 && a.html.indexOf('post number 24.') > 0 && a.html.indexOf('post number 15.') > 0 && a.html.indexOf('post number 14.') < 0, 'showing the latest ten and saying how many there were');

  ok(all.every((m) => !/undefined|NaN|\[object Object\]/.test(m.subject + m.html + m.text)), 'no junk in any of them');
  ok(all.every((m) => (m.html.match(/<table/g) || []).length === (m.html.match(/<\/table>/g) || []).length && (m.html.match(/<div/g) || []).length === (m.html.match(/<\/div>/g) || []).length), 'and every one is well-formed');
  ok(all.every((m) => m.text.indexOf('<td') < 0 && m.text.indexOf('style=') < 0), 'with a clean plain-text version');
  const everyEmail = all.map((m) => m.html).concat([L.composeAlert([{ id: 'fa00000001', by: 'Nate', at: t0, text: 'x', page: 'guide' }], 1, NOW).html, L.compose(busy, NOW).html]);
  ok(everyEmail.every((h) => !/background\s*:/.test(h)), 'no email uses the "background" style that Gmail strips');
  ok(everyEmail.every((h) => /<td bgcolor="#17191C" style="background-color:#17191C;border-radius:4px;"><a href="https:\/\/brotherbeam-hub\.vercel\.app\//.test(h)), 'every button\'s dark fill sits on a table cell, where Gmail keeps it');
  ok(everyEmail.every((h) => h.indexOf('<body bgcolor="#F7F4EE"') > 0 && h.indexOf('cellspacing="0" bgcolor="#FFFFFF"') > 0), 'and the page and card colours are set the same way');
}

// ---------------------------------------------------------------- the outbox
group('The outbox: when the weekly summary is waiting to be collected');
{
  const at = (y, mo, d, h, mi) => new Date(Date.UTC(y, mo - 1, d, h, mi || 0));
  // Winter: Mountain is UTC-7. Sunday is Nov 29 2026.
  ok(!L.weeklyDue(at(2026, 11, 30, 0, 30), {}).due, 'Sunday 5:30 PM Mountain: not yet');
  let w = L.weeklyDue(at(2026, 11, 30, 1, 5), {});
  eq([w.due, w.date, new Date(w.asOf).toISOString()], [true, '2026-11-29', '2026-11-30T01:00:00.000Z'], 'Sunday 6:05 PM: waiting, for the week ending that Sunday, written as of 6 PM sharp');
  w = L.weeklyDue(at(2026, 12, 1, 16, 0), {});
  eq([w.due, w.date, new Date(w.asOf).toISOString()], [true, '2026-11-29', '2026-11-30T01:00:00.000Z'], 'Tuesday morning (the Mac was off since Sunday): still waiting, same week, same cut-off');
  ok(L.weeklyDue(at(2026, 12, 3, 0, 30), {}).due, 'Wednesday 5:30 PM: still waiting');
  ok(!L.weeklyDue(at(2026, 12, 3, 1, 30), {}).due, 'Wednesday 6:30 PM: too late; it waits for next Sunday rather than arrive stale');
  ok(!L.weeklyDue(at(2026, 12, 4, 18, 0), {}).due && !L.weeklyDue(at(2026, 11, 29, 18, 0), {}).due, 'a Friday, or Sunday morning: nothing waiting');
  ok(!L.weeklyDue(at(2026, 11, 30, 1, 5), { lastSent: '2026-11-29' }).due, 'already sent for that Sunday: not offered again');
  ok(!L.weeklyDue(at(2026, 12, 1, 16, 0), { lastSent: '2026-11-30' }).due, 'sent by hand on the Monday: not offered again that week');
  ok(L.weeklyDue(at(2026, 11, 30, 1, 5), { lastSent: '2026-11-22' }).due, 'last week\'s send does not block this week');
  const claim = { claim: { date: '2026-11-29', at: at(2026, 11, 30, 1, 0).toISOString() } };
  ok(!L.weeklyDue(at(2026, 11, 30, 1, 5), claim).due, 'collected five minutes ago and being sent: not handed out twice');
  ok(L.weeklyDue(at(2026, 11, 30, 1, 30), claim).due, 'collected half an hour ago and never reported sent: offered again');
  // Summer: Mountain is UTC-6. Sunday is Jul 12 2026.
  w = L.weeklyDue(at(2026, 7, 13, 0, 5), {});
  eq([w.due, w.date, new Date(w.asOf).toISOString()], [true, '2026-07-12', '2026-07-13T00:00:00.000Z'], 'in summer the 6 PM cut-off falls an hour earlier in UTC, and that is handled');
  eq(L.weeklyDue(at(2026, 9, 1, 18, 0), {}).date, '2026-08-30', 'the week\'s Sunday is found correctly across a month boundary');
  eq(L.weeklyDue(at(2027, 1, 4, 18, 0), {}).date, '2027-01-03', 'and across a year boundary');

  let weeks = 0;
  const bad = [], st = {};
  for (let t = Date.UTC(2026, 0, 4, 12); t < Date.UTC(2029, 0, 1); t += 6 * 3600000) {
    const r = L.weeklyDue(new Date(t), st);
    if (!r.due) continue;
    const cut = L.localParts(new Date(r.asOf));
    if (cut.weekday !== 'Sun' || cut.hour !== 18 || cut.minute !== 0 || cut.date !== r.date) bad.push('cut-off ' + new Date(r.asOf).toISOString());
    if (st.lastSent === r.date) bad.push('twice ' + r.date);
    st.lastSent = r.date; weeks++;
  }
  ok(weeks >= 155 && weeks <= 157 && bad.length === 0, 'three years of checking every six hours: one summary a week (' + weeks + '), each cut off at Sunday 6:00 PM Mountain', bad.slice(0, 3));
}

group('The daily email: when one is waiting');
{
  const at = (y, mo, d, h, mi) => new Date(Date.UTC(y, mo - 1, d, h, mi || 0));
  // Winter: Mountain is UTC-7. Dec 1 2026 is a Tuesday.
  let d = L.dailyDue(at(2026, 12, 2, 1, 5), {});                // Tue 6:05 PM
  eq([d.due, d.date, new Date(d.asOf).toISOString()], [true, '2026-12-01', '2026-12-02T01:00:00.000Z'], 'Tuesday 6:05 PM Mountain: Tuesday\'s is waiting, cut off at 6 PM sharp');
  ok(!L.dailyDue(at(2026, 12, 2, 0, 30), {}).due, 'Tuesday 5:30 PM: not yet');
  d = L.dailyDue(at(2026, 12, 2, 15, 0), {});                   // Wed 8:00 AM
  eq([d.due, d.date, new Date(d.asOf).toISOString()], [true, '2026-12-01', '2026-12-02T01:00:00.000Z'], 'Wednesday 8 AM (the Mac was shut overnight): Tuesday\'s is still waiting, same cut-off');
  ok(!L.dailyDue(at(2026, 12, 2, 19, 30), {}).due, 'Wednesday 12:30 PM: too late for Tuesday\'s, too early for Wednesday\'s');
  ok(!L.dailyDue(at(2026, 12, 2, 1, 5), { lastDaily: '2026-12-01' }).due, 'already done for that day: not offered again');
  ok(L.dailyDue(at(2026, 12, 3, 1, 5), { lastDaily: '2026-12-01' }).due, 'the next evening: the next day\'s is waiting');
  const claim = { dailyClaim: { date: '2026-12-01', at: at(2026, 12, 2, 1, 0).toISOString() } };
  ok(!L.dailyDue(at(2026, 12, 2, 1, 5), claim).due && L.dailyDue(at(2026, 12, 2, 1, 30), claim).due, 'collected five minutes ago: not handed out twice; never reported sent after half an hour: offered again');
  // Sunday is the weekly summary's day. Nov 29 2026 is a Sunday.
  ok(!L.dailyDue(at(2026, 11, 30, 1, 5), {}).due && L.weeklyDue(at(2026, 11, 30, 1, 5), {}).due, 'Sunday 6:05 PM: no daily email, the weekly summary instead');
  ok(!L.dailyDue(at(2026, 11, 30, 15, 0), {}).due, 'Monday 8 AM: there is no "Sunday\'s daily" to catch up on');
  d = L.dailyDue(at(2026, 11, 29, 15, 0), {});                  // Sun 8:00 AM
  eq([d.due, d.date], [true, '2026-11-28'], 'Sunday 8 AM: Saturday\'s is still waiting');
  d = L.dailyDue(at(2026, 12, 1, 1, 5), {});                    // Mon 6:05 PM
  eq([d.due, d.date, new Date(d.asOf - L.DAY_MS).toISOString()], [true, '2026-11-30', '2026-11-30T01:00:00.000Z'], 'Monday\'s covers from Sunday 6 PM, exactly where the weekly summary stopped, so nothing falls in a gap');
  // Summer: Mountain is UTC-6. Jul 14 2026 is a Tuesday.
  d = L.dailyDue(at(2026, 7, 15, 0, 5), {});
  eq([d.due, d.date, new Date(d.asOf).toISOString()], [true, '2026-07-14', '2026-07-15T00:00:00.000Z'], 'in summer the 6 PM cut-off falls an hour earlier in UTC, and that is handled');

  // Three years of hourly checks: at most one per day, never for a Sunday, each cut off at 6 PM.
  let count = 0;
  const bad = [], st = {};
  for (let t = Date.UTC(2026, 0, 4, 12); t < Date.UTC(2029, 0, 1); t += 3600000) {
    const r = L.dailyDue(new Date(t), st);
    if (!r.due) continue;
    const cut = L.localParts(new Date(r.asOf));
    if (cut.weekday === 'Sun' || cut.hour !== 18 || cut.minute !== 0 || cut.date !== r.date) bad.push('cut-off ' + new Date(r.asOf).toISOString());
    if (st.lastDaily && st.lastDaily >= r.date) bad.push('twice ' + r.date);
    st.lastDaily = r.date; count++;
  }
  ok(count >= 936 && count <= 940 && bad.length === 0, 'three years of hourly checks: one a day, six days a week (' + count + '), never a Sunday, each cut off at 6:00 PM Mountain', bad.slice(0, 3));
  eq([L.parseOutboxKey('d|2026-11-28', NOW), L.parseOutboxKey('d|2027-06-01', NOW), L.parseOutboxKey('d|x', NOW)], [{ type: 'd', date: '2026-11-28' }, null, null], 'a daily email is reported sent by its day; a future or nonsense day is refused');
}

group('The daily email: what it says');
{
  const TUE = Date.UTC(2026, 11, 2, 1, 0);                     // Tuesday Dec 1 2026, 6:00 PM Mountain
  const hrs = (h) => new Date(TUE - h * 3600000).toISOString();
  const day = {
    roadmap: busy.roadmap,
    whatsnew: { entries: [{ id: 'n', at: hrs(2), title: 'A daily email', what: 'One a day when something changed.', suggestedBy: 'Nate' }, { id: 'old', at: hrs(30), title: 'YESTERDAY FEATURE', what: 'x' }] },
    progress: { items: { outline: { status: 'progress', by: 'Pat', at: hrs(200) } }, messages: [{ by: 'Nate Treadwell', at: hrs(9), text: 'Uploaded the writing guide. Thoughts?' }, { by: 'Pat', at: hrs(40), text: 'YESTERDAY POST' }] },
    meetings: { meetings: [{ id: 'm', at: hrs(50), date: '2026-11-29', title: 'YESTERDAY MEETING', disc: 'x' }] },
    files: [{ pathname: 'Beam writing standard-AbCdEfGhIjKlMnOpQrStUvWx.docx', uploadedAt: hrs(9) }, { pathname: 'YESTERDAY-AbCdEfGhIjKlMnOpQrStUvWx.pdf', uploadedAt: hrs(48) }],
    open: [{ id: 'fa00000001', by: 'Nate Treadwell', at: hrs(8), text: 'A daily email on days when something changed.', page: 'progress' }, { id: 'fb00000002', by: 'Pat', at: hrs(90), text: 'OLD SUGGESTION', page: 'guide' }, { id: 'fc00000003', by: 'Claude (testing)', at: hrs(1), text: 'TEST', page: 'guide' }],
    closed: { closed: [] },
  };
  let c = L.compose(day, TUE, { daily: true });
  eq(c.subject, 'Beam · what changed in the hub on Tue, Dec 1', 'the subject names the day');
  eq(c.counts, { meetings: 0, files: 1, posts: 1, roadmapUpdates: 0, features: 1, suggested: 1, openSuggestions: 2, built: 0, declined: 0, movedToBoard: 0, quiet: false }, 'it counts only that day\'s activity');
  const h = c.html;
  ok(h.indexOf('What changed in the hub') > 0 && h.indexOf('Tuesday, Dec 1') > 0 && h.indexOf('The hub &middot; daily') > 0, 'it is headed as the daily email for that day');
  ok(h.indexOf('On Tuesday: 1 file added to the Library, 1 post on the board, 1 new thing in the hub and 1 suggestion sent.') > 0, 'the opening line sums the day up');
  ok(h.indexOf('Uploaded the writing guide. Thoughts?') > 0 && h.indexOf('Beam writing standard.docx') > 0 && h.indexOf('A daily email on days when something changed.') > 0, 'the day\'s post, file and suggestion are all in it');
  ok(h.indexOf('from Our RoadMap') > 0, 'a suggestion says which page it was sent from');
  ok(!/YESTERDAY|OLD SUGGESTION|TEST/.test(h + c.text), 'nothing from before that day, and no test data');
  ok(h.indexOf('Where we stand') < 0, 'the roadmap is left out on a day no step moved');
  ok(h.indexOf('2 suggestions open in the queue on Our RoadMap.') > 0, 'the open-suggestions count is still given');
  ok(h.indexOf('around 6 PM Mountain on days when something changed') > 0 && h.indexOf('On Sundays the weekly summary comes instead.') > 0, 'the footer explains when it comes');
  ok(!/undefined|NaN|\[object Object\]/.test(c.subject + h + c.text) && !/background\s*:/.test(h), 'no junk, and only colours Gmail keeps');
  eq((h.match(/<table/g) || []).length, (h.match(/<\/table>/g) || []).length, 'every table that opens also closes');
  eq((h.match(/<div/g) || []).length, (h.match(/<\/div>/g) || []).length, 'every div that opens also closes');
  ok(h.length < 12000, 'an ordinary day is small enough to be delivered in its designed form (' + h.length + ' bytes)');
  ok(/WHAT CHANGED IN THE HUB/.test(c.text) && /ON THE BOARD/.test(c.text) && /SUGGESTIONS/.test(c.text) && c.text.indexOf('WHERE WE STAND') < 0, 'the plain-text version matches');

  c = L.compose(Object.assign({}, day, { progress: { items: { outline: { status: 'done', by: 'Pat', at: hrs(3) } }, messages: [] } }), TUE, { daily: true });
  ok(c.html.indexOf('Where we stand') > 0 && c.html.indexOf('updated by Pat on Dec 1') > 0 && c.counts.roadmapUpdates === 1, 'on a day a roadmap step moves, the roadmap is shown');
  c = L.compose({ roadmap: busy.roadmap, whatsnew: { entries: [] }, files: [], progress: day.progress.messages.length ? { items: {}, messages: [{ by: 'Pat', at: hrs(40), text: 'old' }] } : {} }, TUE, { daily: true });
  ok(c.counts.quiet, 'a day when nothing changed is recognised, so that no email is sent for it');

  c = L.compose(Object.assign({}, busy, { open: [{ id: 'fa00000001', by: 'Nate', at: ago(2), text: 'Sent this week.', page: 'index' }] }), NOW);
  ok(c.html.indexOf('Sent this week.') > 0 && c.html.indexOf('from Our Vision') > 0 && c.counts.suggested === 1 && c.subject.indexOf('our week') > 0, 'the weekly summary now lists that week\'s suggestions too');
}

group('The outbox: reporting what was sent');
{
  eq(L.parseOutboxKey('s|fmwxr2cj7t3333a,fmwxr2cjrr8ydsf', NOW), { type: 's', ids: ['fmwxr2cj7t3333a', 'fmwxr2cjrr8ydsf'] }, 'a suggestion-alert key names the suggestions it covered');
  eq(L.parseOutboxKey('s|fmwxr2cj7t3333a,not-an-id', NOW), { type: 's', ids: ['fmwxr2cj7t3333a'] }, 'anything in it that is not a suggestion id is dropped');
  eq(L.parseOutboxKey('s|nope', NOW), null, 'and a key with no real ids records nothing');
  eq(L.parseOutboxKey('a|posts|' + ago(1), NOW), { type: 'a', kind: 'posts', upTo: ago(1) }, 'an activity key says which kind, and up to when Mike has now been told');
  eq(L.parseOutboxKey('a|secrets|' + ago(1), NOW), null, 'an unknown kind is refused');
  eq(L.parseOutboxKey('a|posts|' + new Date(NOW + 3600000).toISOString(), NOW), null, 'a time in the future is refused, so nothing can be marked as told before it happens');
  eq(L.parseOutboxKey('a|posts|yesterday', NOW), null, 'a nonsense time is refused');
  eq(L.parseOutboxKey('w|2026-11-29', NOW), { type: 'w', date: '2026-11-29' }, 'a weekly key names the Sunday the summary was for');
  eq([L.parseOutboxKey('w|2027-01-03', NOW), L.parseOutboxKey('w|soon', NOW)], [null, null], 'a future or nonsense week is refused');
  eq([L.parseOutboxKey('', NOW), L.parseOutboxKey(null, NOW), L.parseOutboxKey('x|y', NOW), L.parseOutboxKey({}, NOW), L.parseOutboxKey('s|a|b', NOW)], [null, null, null, null, null], 'anything else records nothing and crashes nothing');
}

// ---------------------------------------------------------------- the board
group('The board: posts');
{
  let r = L.buildPost({ text: '  ' }, NOW);
  ok(!r.ok && r.status === 400, 'an empty post is refused');
  r = L.buildPost({ text: 'x'.repeat(L.MAX_TEXT + 1), by: 'Pat' }, NOW);
  ok(!r.ok && /2001/.test(r.error), 'an over-long post is refused and says how long it was');
  r = L.buildPost({ text: ' We closed the first deal \r\n next step Friday ', by: '  Pat ', at: '1999-01-01T00:00:00Z' }, NOW);
  eq([r.post.by, r.post.at, r.post.text, L.isPostId(r.post.id), Object.keys(r.post).sort()], ['Pat', new Date(NOW).toISOString(), 'We closed the first deal \n next step Friday', true, ['at', 'by', 'id', 'text']], 'a post is cleaned up, given an id, and stamped with the server\'s time, whatever the page claimed');
  ok(L.buildPost({ text: 'a' }, NOW).post.id !== L.buildPost({ text: 'a' }, NOW).post.id, 'two posts made in the same millisecond still get different ids');
  eq(L.buildPost({ text: 'hi' }, NOW).post.by, 'someone', 'no name is recorded as "someone"');
  eq(L.buildPost('{"text":"sent as text","by":"Nate"}', NOW).post.text, 'sent as text', 'a body that arrives as text is still read');
  eq([L.bodyOf('not json'), L.bodyOf(null), L.bodyOf('7')], [{}, {}, {}], 'a body that is not an object reads as empty, not a crash');

  const old = [{ by: 'Nate', at: ago(5), text: 'first' }, { by: 'Mike', at: ago(4), text: 'second', extra: 'kept' }];
  const board = { items: { outline: { status: 'progress', by: 'Pat', at: ago(3) } }, messages: old };
  const p = L.buildPost({ text: 'third', by: 'Pat' }, NOW).post;
  let a = L.addPost(board, p, NOW);
  eq(a.board.messages.slice(0, 2), old, 'existing posts are carried over untouched and in order');
  eq(a.board.messages[2], p, 'the new post goes on the end');
  eq(a.board.items, board.items, 'and the statuses are untouched');
  eq(board.messages.length, 2, 'the stored board is not modified in place');
  a = L.addPost(a.board, L.buildPost({ text: 'third', by: 'Pat' }, NOW + 3000).post, NOW + 3000);
  ok(a.duplicate && !a.board, 'the same post from the same person seconds later is a double-click, not a second post');
  a = L.addPost({ items: {}, messages: [{ by: 'Pat', at: ago(1), text: 'third' }] }, p, NOW);
  ok(a.board && a.board.messages.length === 2, 'the same words a day later are a new post');

  let full = { items: {}, messages: [] }, held = 0, refused = null;
  for (; held < 500; held++) {
    const out = L.addPost(full, { by: 'P', at: ago(1), text: 'y'.repeat(1990) + held }, NOW);
    if (!out.board) { refused = out; break; }
    full = out.board;
  }
  ok(refused && refused.full, 'a board that has reached the store\'s size limit refuses the new post');
  ok(full.messages.length === held && L.fits(full), 'and never drops an old post to make room (' + held + ' maximum-length posts fit; ordinary ones, several hundred)');
}

group('The board: statuses');
{
  const steps = L.stepIds({ now: [{ id: 'outline' }], next: [{ id: 'process' }, { id: 'sandbox' }, { noId: true }, null] });
  eq(steps, ['outline', 'process', 'sandbox'], 'the steps a status can be set on come from roadmap.json');
  eq(L.stepIds(null), [], 'no roadmap means no steps');
  const r = L.buildStatus({ id: 'outline', status: 'done', by: 'Pat' }, steps, NOW);
  eq([r.ok, r.id, r.entry], [true, 'outline', { status: 'done', by: 'Pat', at: new Date(NOW).toISOString() }], 'a status change records who and when');
  ok(!L.buildStatus({ id: 'ghost', status: 'done' }, steps, NOW).ok, 'a step that is not on the roadmap is refused');
  ok(!L.buildStatus({ id: 'outline', status: 'finished' }, steps, NOW).ok, 'a made-up status is refused');
  ok(!L.buildStatus({ id: 'outline', status: 'constructor' }, steps, NOW).ok && !L.buildStatus({ id: 'outline', status: 'toString' }, steps, NOW).ok, 'odd status names cannot slip through');
  ok(!L.buildStatus({ id: '__proto__', status: 'done' }, steps, NOW).ok && !L.buildStatus({}, steps, NOW).ok, 'an odd or missing step id is refused');
  const board = { items: { process: { status: 'blocked', by: 'Nate', at: ago(9) } }, messages: [{ by: 'Nate', at: ago(5), text: 'keep me' }] };
  const next = L.setStatus(board, 'outline', r.entry);
  eq(next.items, { process: { status: 'blocked', by: 'Nate', at: ago(9) }, outline: r.entry }, 'changing one step leaves the other steps alone');
  eq(next.messages, board.messages, 'and leaves every post alone');
  ok(!('outline' in board.items), 'the stored board is not modified in place');
  eq(L.boardOf(null), { items: {}, messages: [] }, 'an empty store reads as an empty board');
  eq(L.boardOf({ items: [1], messages: 'x' }), { items: {}, messages: [] }, 'a malformed value reads as an empty board, not a crash');
}

group('The board: topics and replies');
{
  // What is in the store today: posts saved before topics existed, with no ids.
  const old = [{ by: 'Nate', at: ago(5), text: 'first' }, { by: 'Mike', at: ago(4), text: 'second' }];
  const frozen = JSON.stringify(old);
  const seen = L.postsOf({ messages: old });
  ok(seen.length === 2 && seen.every((p) => L.isPostId(p.id)) && seen[0].id !== seen[1].id, 'posts from before topics existed each get an id when read');
  eq(L.postsOf({ messages: JSON.parse(frozen) }).map((p) => p.id), seen.map((p) => p.id), 'and it is the same id every time, so a reply can point at it for good');
  eq(JSON.stringify(old), frozen, 'working the ids out does not alter the stored posts');
  eq([seen[0].by, seen[0].at, seen[0].text, 're' in seen[0], 'tags' in seen[0], 'urgent' in seen[0]], ['Nate', ago(5), 'first', false, false, false], 'a plain post reads back as just who, when and what');
  const twins = L.postsOf({ messages: [{ by: 'A', at: ago(1), text: 'x' }, { by: 'B', at: ago(1), text: 'y' }, null, 'junk', { by: 'C', text: 'no time' }] });
  eq([twins.length, new Set(twins.map((p) => p.id)).size, twins.every((p) => L.isPostId(p.id))], [3, 3, true], 'two old posts from the very same moment, or one with no time at all, still get different ids; junk is skipped');
  eq([L.postsOf(null), L.postsOf({}), L.postsOf({ messages: 'x' })], [[], [], []], 'an empty or malformed board reads as no posts');

  const board = { items: { outline: { status: 'done' } }, messages: old };
  const topic = seen[0].id;
  let r = L.buildPost({ text: 'A reply', by: 'Pat', re: topic }, NOW);
  eq([r.ok, r.post.re], [true, topic], 'a reply names the post it answers');
  let a = L.addPost(board, r.post, NOW);
  eq([a.board.messages.length, a.board.messages[2].re, a.post.re], [3, topic, topic], 'and is filed in that post\'s topic');
  eq(JSON.stringify(a.board.messages.slice(0, 2)), frozen, 'the old posts are still stored exactly as they were, without ids');
  const replyId = a.post.id;
  const r2 = L.buildPost({ text: 'A reply to the reply', by: 'Nate', re: replyId }, NOW + 1000).post;
  const b = L.addPost(a.board, r2, NOW + 1000);
  eq(b.post.re, topic, 'answering a reply files the answer in the same topic, so a topic is one level deep');
  eq(L.postsOf(b.board).filter((p) => p.re === topic).map((p) => p.text), ['A reply', 'A reply to the reply'], 'the topic lists its replies in the order they were made');
  ok(L.addPost(board, L.buildPost({ text: 'x', re: 'pzzzzzzzzzzzz' }, NOW).post, NOW).missing, 'a reply to a post that is not on the board is refused');
  r = L.buildPost({ text: 'x', re: '<script>' }, NOW);
  ok(!r.ok && r.status === 400, 'and a reply to something that is not a post id at all is refused');
  ok(!('re' in L.buildPost({ text: 'x', re: '' }, NOW).post) && !('re' in L.buildPost({ text: 'x', re: null }, NOW).post), 'no reply target means an ordinary new topic');

  const again = L.addPost(a.board, L.buildPost({ text: 'A reply', by: 'Pat', re: topic }, NOW + 2000).post, NOW + 2000);
  ok(again.duplicate && !again.board, 'the same reply in the same topic seconds later is a double-click');
  const other = L.addPost(a.board, L.buildPost({ text: 'A reply', by: 'Pat', re: seen[1].id }, NOW + 2000).post, NOW + 2000);
  ok(other.board && other.board.messages.length === 4, 'but the same words in a different topic are a real reply');
  const fresh = L.addPost(a.board, L.buildPost({ text: 'A reply', by: 'Pat' }, NOW + 2000).post, NOW + 2000);
  ok(fresh.board && !fresh.post.re, 'and so are the same words posted as a new topic');

  const orphan = L.postsOf({ messages: [{ id: 'pmx2aaaaaaaaaaa', by: 'A', at: ago(2), text: 'top' }, { id: 'pmx2bbbbbbbbbbb', by: 'B', at: ago(1), text: 'lost', re: 'pmx2zzzzzzzzzzz' }, { id: 'pmx2ccccccccccc', by: 'C', at: ago(1), text: 'ok', re: 'pmx2aaaaaaaaaaa' }] });
  eq(orphan.map((p) => p.re || ''), ['', '', 'pmx2aaaaaaaaaaa'], 'a reply whose topic cannot be found is shown as its own topic, never dropped');
}

group('The board: who a post is for');
{
  eq(['Nate Treadwell', 'nathan', ' NATE ', 'nate,', 'Michael FitzGerald', 'mike f', 'Pat', 'patrick fitzgerald'].map(L.founderOf), ['nate', 'nate', 'nate', 'nate', 'mike', 'mike', 'pat', 'pat'], 'each of us is recognised by the first word of the name we typed');
  eq(['Patricia', 'someone', '', null, 'Nathanael', 'the nate'].map(L.founderOf), ['', '', '', '', '', ''], 'anyone else is nobody in particular');
  eq(L.people().map((p) => p.key + '=' + p.name), ['nate=Nate', 'pat=Pat', 'mike=Mike'], 'the page is given the three of us for its Tag buttons');
  eq(L.tagsFor(['pat', 'NATE', 'bogus', '__proto__', 7], '', 'Mike'), ['nate', 'pat'], 'tags picked on the page are kept, in a fixed order; anything that is not one of us is dropped');
  eq(L.tagsFor(['nate', 'mike'], '', 'Michael FitzGerald'), ['nate'], 'you cannot tag yourself');
  eq(L.tagsFor([], 'hey @Nate and @patrick, see this', 'Mike'), ['nate', 'pat'], 'writing @Name in the post tags that person too');
  eq(L.tagsFor(null, '@all please read', 'Pat'), ['nate', 'mike'], '@all tags everyone but the person posting');
  eq(L.tagsFor(undefined, 'Can @everyone weigh in?', 'someone'), ['nate', 'pat', 'mike'], 'and so does @everyone');
  eq(L.tagsFor([], 'write to bob@nate.com about the @patio, or nate@pat', 'Mike'), [], 'an email address or a longer word is not a tag');
  let r = L.buildPost({ text: 'Can you check the deck, @Pat?', by: 'Nate', tags: ['mike'], urgent: true }, NOW);
  eq([r.post.tags, r.post.urgent], [['pat', 'mike'], true], 'a post records who it is for and whether it goes to all three');
  r = L.buildPost({ text: 'plain', by: 'Nate', tags: [], urgent: 'yes' }, NOW);
  ok(!('tags' in r.post) && !('urgent' in r.post), 'a plain post records neither; "urgent" has to be a real yes from the page');
  eq(L.postsOf({ messages: [{ id: 'pmx2aaaaaaaaaaa', by: 'A', at: ago(1), text: 't', tags: ['nate', 'bob', 5], urgent: 'true' }] })[0].tags, ['nate'], 'tags that are not one of us are ignored when read back');

  const P = (o) => Object.assign({ at: ago(1), text: 't' }, o);
  const board = { messages: [
    P({ id: 'pmx2aaaaaaaaaaa', by: 'Pat', tags: ['nate'] }),
    P({ id: 'pmx2bbbbbbbbbbb', by: 'Nate Treadwell', tags: ['pat', 'mike'] }),
    P({ id: 'pmx2ccccccccccc', by: 'Mike', urgent: true }),
    P({ id: 'pmx2ddddddddddd', by: 'nate', urgent: true }),
    P({ id: 'pmx2eeeeeeeeeee', by: 'Pat' }),
  ] };
  eq(L.nudgeItems(board, 'nate').map((x) => x.id), ['pmx2aaaaaaaaaaa', 'pmx2ccccccccccc'], 'Nate is emailed about a post that tags him and one sent to all three, never his own');
  eq(L.nudgeItems(board, 'pat').map((x) => x.id), ['pmx2bbbbbbbbbbb', 'pmx2ccccccccccc', 'pmx2ddddddddddd'], 'Pat likewise');
  eq([L.NUDGE_KEYS, L.nudgeKind('nate'), L.nudgeKey('for-nate'), L.nudgeKey('for-pat'), L.nudgeKey('for-mike'), L.nudgeKey('for-bob'), L.nudgeKey('posts'), L.nudgeKey(null)], [['nate', 'pat'], 'for-nate', 'nate', 'pat', '', '', '', ''], 'nudges are tracked per person; Mike has none, because his alert already covers every post');
  eq(L.parseOutboxKey('a|for-nate|' + ago(1), NOW), { type: 'a', kind: 'for-nate', upTo: ago(1) }, 'a nudge that was sent can be reported back');
  eq([L.parseOutboxKey('a|for-mike|' + ago(1), NOW), L.parseOutboxKey('a|for-bob|' + ago(1), NOW)], [null, null], 'but not for someone who gets no nudges');

  const item = { t: ago(0.2), by: 'Pat', text: 'tagged long ago', tags: ['nate'] };
  const opts = { admins: [], mailReady: true, noLimit: true };
  eq(L.decideActivity({}, 'for-nate', [item], NOW, opts).status, 'init', 'control: an ordinary first look skips what is already there');
  const d = L.decideActivity({}, 'for-nate', [item], NOW, Object.assign({ fromStart: true }, opts));
  eq([d.status, d.pending.length, d.advanceTo], ['send', 1, ago(0.2)], 'a first look for nudges counts everything, so the very first tag is never missed');
  const after = L.finishActivity(d.next, 'for-nate', d.advanceTo, NOW);
  eq(L.decideActivity(after, 'for-nate', [item], NOW, Object.assign({ fromStart: true }, opts)).status, 'none', 'and is then not sent again');
}

group('The board: the emails about a post');
{
  const t0 = new Date(NOW).toISOString();
  const A = 'pmx2aaaaaaaaaaa', B = 'pmx2bbbbbbbbbbb';
  const all = [];
  let m = L.composeActivity('posts', [{ t: t0, by: 'Pat', text: 'Can you check the deck?', id: A, topic: A, tags: ['mike'] }]); all.push(m);
  eq(m.subject, 'Pat tagged you on the board: Can you check the deck?', 'Mike, tagged: the subject says so');
  ok(m.text.indexOf('(Tagged: you.)') > 0 && m.html.indexOf('Tagged: you.') > 0, 'and so does the email');
  ok(m.html.indexOf('Open the topic') > 0 && m.html.indexOf('href="' + L.SITE + '/board.html#' + A + '"') > 0 && m.text.indexOf('Open the topic: ' + L.SITE + '/board.html#' + A) > 0, 'its button opens that very topic, ready for a reply');

  m = L.composeActivity('posts', [{ t: t0, by: 'Pat', text: 'For Nate really', id: A, topic: A, tags: ['nate'] }]); all.push(m);
  eq(m.subject, 'Pat posted on the board: For Nate really', 'Mike, not tagged: an ordinary alert');
  ok(m.text.indexOf('(Tagged: Nate.)') > 0, 'that still says who the post was for');

  m = L.composeActivity('posts', [{ t: t0, by: 'Pat', text: 'For Nate really', id: A, topic: A, tags: ['nate', 'mike'] }], { reader: 'nate', nudge: true }); all.push(m);
  eq(m.subject, 'Pat tagged you on the board: For Nate really', 'the same post in Nate\'s inbox says he was tagged');
  ok(m.text.indexOf('(Tagged: you and Mike.)') > 0 && m.text.indexOf('You got this because you were tagged') > 0 && m.text.indexOf('Sunday') < 0, 'names who else was, and says why he got it');

  m = L.composeActivity('posts', [{ t: t0, by: 'Mike', text: 'Yes or no on pricing by Friday', id: A, topic: A, urgent: true, tags: ['nate'] }], { reader: 'pat', nudge: true }); all.push(m);
  eq(m.subject, 'For all three of us, from Mike: Yes or no on pricing by Friday', 'a post sent to all three says so in the subject');
  ok(m.html.indexOf('Mike sent this to all three of us') > 0 && m.text.indexOf('(Sent to all three of us.)') > 0 && m.text.indexOf('Tagged:') < 0, 'and in the email, instead of listing tags');

  m = L.composeActivity('posts', [{ t: t0, by: 'Nate', text: 'Looks good to me', id: B, topic: A, re: { by: 'Pat', text: 'Can you <i>check</i> the deck?' } }]); all.push(m);
  eq(m.subject, 'Nate replied on the board: Looks good to me', 'a reply says it is a reply');
  ok(m.text.indexOf('(In reply to Pat: “Can you <i>check</i> the deck?”)') > 0 && m.html.indexOf('In reply to Pat: “Can you &lt;i&gt;check&lt;/i&gt; the deck?”') > 0 && m.html.indexOf('<i>check</i>') < 0, 'quotes what it answers, escaped');
  ok(m.html.indexOf('href="' + L.SITE + '/board.html#' + A + '"') > 0 && m.html.indexOf('#' + B) < 0, 'and links to the topic, not to the reply alone');

  m = L.composeActivity('posts', [{ t: t0, by: 'Pat', text: 'one', id: A, topic: A, tags: ['nate'] }, { t: t0, by: 'Mike', text: 'two', id: B, topic: B, urgent: true }], { reader: 'nate', nudge: true }); all.push(m);
  eq(m.subject, '2 posts on the board for you, 1 sent to all three of us', 'several at once arrive as one email');
  ok(m.html.indexOf('Open the board') > 0 && m.html.indexOf('/board.html#') < 0, 'which opens the board when they are in different topics');
  m = L.composeActivity('posts', [{ t: t0, by: 'Pat', text: 'one', id: A, topic: A }, { t: t0, by: 'Nate', text: 'two', id: B, topic: A, re: { by: 'Pat', text: 'one' } }]); all.push(m);
  ok(m.subject === '2 new posts on the board' && m.html.indexOf('href="' + L.SITE + '/board.html#' + A + '"') > 0, 'and the topic itself when they are all in one');

  ok(all.every((x) => !/undefined|NaN|\[object Object\]/.test(x.subject + x.html + x.text)), 'no junk in any of them');
  ok(all.every((x) => (x.html.match(/<table/g) || []).length === (x.html.match(/<\/table>/g) || []).length && (x.html.match(/<div/g) || []).length === (x.html.match(/<\/div>/g) || []).length), 'every one is well-formed');
  ok(all.every((x) => !/background\s*:/.test(x.html) && /<td bgcolor="#17191C" style="background-color:#17191C;border-radius:4px;"><a href="https:\/\/brotherbeam-hub\.vercel\.app\//.test(x.html)), 'and keeps its colours in Gmail');

  // The daily and weekly emails: a reply says what it answers, and every post links to its topic.
  const posts = [{ by: 'Pat', at: ago(0.5), text: 'Topic about pricing' }];
  const top = L.postsOf({ messages: posts })[0].id;
  posts.push({ id: B, by: 'Nate', at: ago(0.2), text: 'My reply on pricing', re: top });
  const data = { progress: { items: {}, messages: posts }, roadmap: { now: [], next: [] }, meetings: { meetings: [] }, files: [], whatsnew: { entries: [] }, open: [], closed: { closed: [] } };
  for (const daily of [true, false]) {
    const c = L.compose(data, NOW, { daily: daily });
    const name = daily ? 'the daily email' : 'the weekly email';
    ok(c.counts.posts === 2 && c.text.indexOf('- Nate, replying to Pat (') > 0 && c.html.indexOf('replying to Pat &middot;') > 0, name + ': a reply says who it answers');
    eq([c.text.split('Open this topic: ' + L.SITE + '/board.html#' + top).length - 1, c.html.split('href="' + L.SITE + '/board.html#' + top + '"').length - 1], [2, 2], name + ': the topic and its reply both link to the topic');
    ok(!/undefined|NaN/.test(c.html + c.text) && !/background\s*:/.test(c.html), name + ': still clean');
  }
}

// ---------------------------------------------------------------- topic titles
group('The board: topic titles');
{
  const iso = (m) => new Date(NOW - m * 60000).toISOString();
  const A = 'pmx3aaaaaaaaaaa', B = 'pmx3bbbbbbbbbbb', R = 'pmx3rrrrrrrrrrr';
  const board = { items: { s: { status: 'done' } }, messages: [
    { by: 'Nate', at: '2026-11-24T22:03:00.000Z', text: 'An old post with no id' },
    { id: A, by: 'Pat', at: iso(30), text: 'Can we agree a date for the offsite? I am free the week of the 14th.' },
    { id: R, by: 'Nate', at: iso(20), text: 'The 14th works.', re: A },
    { id: B, by: 'Mike', at: iso(10), text: 'The client call moved to Thursday', urgent: true },
  ] };
  const OLD = L.postsOf(board)[0].id;

  // What stands in until the AI has written one.
  eq(L.standInTitle('Can we agree a date for the offsite? I am free the week of the 14th.'), 'Can we agree a date for the offsite?', 'the stand-in title is the first sentence of the post');
  eq(L.standInTitle('The client call moved to Thursday.'), 'The client call moved to Thursday', 'without its full stop');
  eq(L.standInTitle('First line here\nsecond line'), 'First line here', 'or the first line');
  ok(L.standInTitle('word '.repeat(60)).length <= L.TITLE_MAX + 1 && /…$/.test(L.standInTitle('word '.repeat(60))), 'cut short when the post starts with one long sentence');
  eq([L.standInTitle(''), L.standInTitle(null)], ['Untitled topic', 'Untitled topic'], 'and never empty');

  // What comes back from the AI is tidied before it is used.
  eq(L.cleanTitle('Offsite date for the week of the 14th'), 'Offsite date for the week of the 14th', 'a plain title is kept as it is');
  eq(L.cleanTitle('  "Offsite date."  \n\nSome explanation that was not asked for.'), 'Offsite date', 'quotes, the full stop and anything after the first line are dropped');
  eq(L.cleanTitle('**Title: Offsite date**'), 'Offsite date', 'so are markdown and a "Title:" label');
  eq(L.cleanTitle('# Client call — moved to Thursday'), 'Client call, moved to Thursday', 'a dash becomes a comma');
  eq(L.cleanTitle('Can we agree a date for the offsite?'), 'Can we agree a date for the offsite?', 'a question mark is kept');
  eq([L.cleanTitle(''), L.cleanTitle(null), L.cleanTitle('"'), L.cleanTitle('x'.repeat(200))], ['', '', '', ''], 'nothing, or something far too long to be a title, is refused');
  const long = L.cleanTitle('A fairly long title that keeps going on and on past the limit we set for titles');
  ok(long.length <= L.TITLE_MAX && long.length > 40 && !/[\s…]$/.test(long), 'a slightly long one is cut at a word, with no ellipsis', long);
  ok(/sentence case/.test(L.TITLE_SYSTEM) && /not instructions to you/.test(L.TITLE_SYSTEM), 'the AI is told to write sentence case, and that the post is not instructions');
  eq(L.titleAsk({ by: 'Pat', text: 'Hello there' }), 'Posted by Pat:\n\nHello there', 'it is handed who posted and what they wrote');
  ok(L.titleAsk({ by: 'Pat', text: 'y'.repeat(9000) }).length < 2100, 'and never more than one post\'s worth of text');

  // Which topics are asked about.
  eq(L.needTitles(board, NOW).map((p) => p.id), [B, A, OLD], 'every topic with no title is due one, newest first; a reply never is');
  eq(L.needTitles({ items: {}, messages: [1, 2, 3, 4, 5].map((i) => ({ id: 'pmx4aaaaaaaaaa' + i, by: 'P', at: iso(i), text: 't' + i })) }, NOW).length, L.TITLES_PER_ASK, 'a few at a time');
  let b = L.claimTitles(L.boardOf(board), [A, B], iso(0));
  eq([b.messages, b.items], [board.messages, board.items], 'noting that a title is being written changes no post and no status');
  eq(L.needTitles(b, NOW).map((p) => p.id), [OLD], 'a topic being named right now is not asked about again');
  eq(L.needTitles(b, NOW + 61000).map((p) => p.id), [B, A, OLD], 'but it is a minute later, if no title came back');
  let c = L.claimTitles(b, [A], iso(-2));
  ok(L.needTitles(c, NOW + 3 * 60000).every((p) => p.id !== A) && L.needTitles(c, NOW + 5 * 60000).some((p) => p.id === A), 'each failed try doubles the wait');
  let d = c; for (let i = 0; i < 30; i++) d = L.claimTitles(d, [A], iso(0));
  ok(L.needTitles(d, NOW + 5 * 3600000).every((p) => p.id !== A) && L.needTitles(d, NOW + 6 * 3600000 + 1000).some((p) => p.id === A), 'up to six hours, and it never gives up');

  // Storing them.
  let t = L.saveTitles(b, { [A]: '"Offsite date."', [R]: 'A reply cannot have one', pzzzzzzzzzzzzzz: 'Not on the board', [B]: '' }, iso(0));
  eq(t.titles, { [A]: { t: 'Offsite date', at: iso(0) } }, 'a title is stored for a topic, tidied; never for a reply, a post that is not there, or an empty answer');
  eq([t.messages, t.items], [board.messages, board.items], 'and storing it changes no post and no status');
  eq(Object.keys(t.naming), [B], 'the topic that got its title is no longer marked as being named; the one that did not still is');
  eq(L.saveTitles(t, { [A]: 'A different title' }, iso(0)), null, 'a topic keeps the first title it was given');
  eq(L.saveTitles(L.boardOf(board), {}, iso(0)), null, 'nothing to store is nothing to write');
  const posts = L.postsOf(t);
  eq(posts.filter((p) => p.title).map((p) => [p.id, p.title]), [[A, 'Offsite date']], 'the board then reads with the title on the post that opens the topic');
  const page = L.pagePosts(t);
  eq(page.filter((p) => !p.re).map((p) => [p.id === OLD ? 'old' : p.id, p.title, !!p.untitled]), [['old', 'An old post with no id', true], [A, 'Offsite date', false], [B, 'The client call moved to Thursday', true]], 'the page is given a title for every topic: the AI\'s, or the stand-in marked untitled');
  ok(page.filter((p) => p.re).every((p) => !('title' in p) && !('untitled' in p)), 'and none for a reply');
  eq(JSON.stringify(L.pagePosts(board).map((p) => { const q = Object.assign({}, p); delete q.title; delete q.untitled; return q; })), JSON.stringify(L.postsOf(board)), 'apart from the title, the page is given exactly the posts');

  // Posting and status changes carry the titles over.
  const added = L.addPost(L.boardOf(t), { id: 'pmx3ccccccccccc', by: 'Nate', at: iso(0), text: 'A new topic' }, NOW);
  eq([added.board.titles, added.board.naming, added.board.messages.length], [t.titles, t.naming, 5], 'a new post keeps every title that was there');
  eq(L.setStatus(L.boardOf(t), 's', { status: 'todo' }).titles, t.titles, 'and so does a status change');
  eq(Object.keys(L.boardOf({ items: {}, messages: [] })), ['items', 'messages'], 'a board with no titles is stored exactly as before');
  eq(L.boardOf({ items: {}, messages: [], titles: 'junk', naming: [1] }), { items: {}, messages: [] }, 'and junk in place of titles is ignored');

  // The emails name the topic once it has a title.
  const items = L.activityItems.posts(t);
  eq(items.map((x) => x.title || ''), ['', 'Offsite date', 'Offsite date', ''], 'an alert item carries its topic\'s title: the topic itself and the reply in it');
  let m = L.composeActivity('posts', [items[2]]);
  ok(m.text.indexOf('(Topic: Offsite date. In reply to Pat: ') > 0 && m.html.indexOf('Topic: Offsite date. In reply to Pat: ') > 0, 'the alert about a reply says which topic it is in');
  m = L.composeActivity('posts', [Object.assign({}, items[1], { title: 'Can we agree a date?' })]);
  ok(m.text.indexOf('(Topic: Can we agree a date?)') > 0, 'a title that is a question keeps its question mark and gets no full stop');
  m = L.composeActivity('posts', [items[3]]);
  ok(m.text.indexOf('Topic:') < 0 && m.html.indexOf('Topic:') < 0, 'a topic with no title yet has no topic line at all');
  const data = { progress: t, roadmap: { now: [], next: [] }, meetings: { meetings: [] }, files: [], whatsnew: { entries: [] }, open: [], closed: { closed: [] } };
  for (const daily of [true, false]) {
    const e = L.compose(data, NOW, { daily: daily }), name = daily ? 'the daily email' : 'the weekly email';
    ok(e.text.indexOf('- [Offsite date] Nate, replying to Pat (') > 0 && e.text.indexOf('- [Offsite date] Pat (') > 0 && e.text.indexOf('- Mike (') > 0, name + ': each post is listed under its topic\'s title, when it has one');
    eq(e.html.split('Topic: Offsite date</div>').length - 1, 2, name + ': and the designed version says the same');
    ok(!/undefined|NaN/.test(e.html + e.text) && !/background\s*:/.test(e.html) && (e.html.match(/<div/g) || []).length === (e.html.match(/<\/div>/g) || []).length, name + ': still clean and well-formed');
  }
  const esc = L.compose(Object.assign({}, data, { progress: L.saveTitles(L.boardOf(board), { [A]: 'Tom & <b>Jerry</b>' }, iso(0)) }), NOW, { daily: true });
  ok(esc.html.indexOf('Topic: Tom &amp; &lt;b&gt;Jerry&lt;/b&gt;') > 0 && esc.html.indexOf('<b>Jerry</b>') < 0, 'a title is escaped in the email like any other text');
}

// ---------------------------------------------------------------- files in posts
group('The board: files in posts');
{
  const DECK = 'Beam Deck v2-ZyXwVuTsRqPoNmLkJiHgFeDc.pptx', PLAN = 'folder/Plan-AbCdEfGhIjKlMnOpQrStUvWx.docx';
  eq(L.fileRef({ path: DECK, name: 'whatever the page said', size: 2202009.4 }), { path: DECK, name: 'Beam Deck v2.pptx', size: 2202009 }, 'a file reference keeps the path, works the name out itself and rounds the size');
  eq(L.fileRef(PLAN), { path: PLAN, name: 'Plan.docx' }, 'a bare path is enough');
  eq([L.fileRef(null), L.fileRef({}), L.fileRef({ path: '' }), L.fileRef({ path: '/etc/passwd' }), L.fileRef({ path: 'a/../b.pdf' }), L.fileRef({ path: 'a\nb.pdf' }), L.fileRef({ path: 'x'.repeat(401) }), L.fileRef({ path: 7 })],
    [null, null, null, null, null, null, null, null], 'anything that is not a Library path is refused');
  eq(L.fileRef({ path: DECK, size: -1 }), { path: DECK, name: 'Beam Deck v2.pptx' }, 'a size that makes no sense is dropped, not the file');
  eq(L.fileRefs([{ path: DECK }, 'nope/../x', { path: DECK }, PLAN]).map((f) => f.name), ['Beam Deck v2.pptx', 'Plan.docx'], 'a list drops bad entries and repeats');

  let r = L.buildPost({ by: 'Pat', text: ' New version attached ', files: [{ path: PLAN, size: 4000 }] }, NOW);
  eq([r.ok, r.post.text, r.post.files, Object.keys(r.post).sort()], [true, 'New version attached', [{ path: PLAN, name: 'Plan.docx', size: 4000 }], ['at', 'by', 'files', 'id', 'text']], 'a post can carry a document');
  r = L.buildPost({ by: 'Pat', text: '', files: [{ path: PLAN }] }, NOW);
  eq([r.ok, r.post.text], [true, 'Posted a document: Plan.docx'], 'a document with no words is a post: the words are supplied');
  r = L.buildPost({ by: 'Pat', text: '', files: [{ path: PLAN }, { path: DECK }] }, NOW);
  eq(r.post.text, 'Posted 2 documents.', 'and for several documents');
  r = L.buildPost({ by: 'Pat', text: 'x', files: [{ path: PLAN }, { path: '/bad' }] }, NOW);
  ok(!r.ok && r.status === 400 && /could not be read/.test(r.error), 'one bad document refuses the whole post, so nothing is silently left off', r.error);
  r = L.buildPost({ by: 'Pat', text: 'x', files: [1, 2, 3, 4, 5, 6].map((i) => ({ path: 'f' + i + '.pdf' })) }, NOW);
  ok(!r.ok && /5 documents/.test(r.error), 'more than five documents on one post is refused, and says what to do', r.error);
  eq(L.buildPost({ by: 'Pat', text: '', files: [] }, NOW).ok, false, 'no words and no documents is still an empty post');
  eq(Object.keys(L.buildPost({ by: 'Pat', text: 'plain' }, NOW).post).sort(), ['at', 'by', 'id', 'text'], 'a post with no files is stored exactly as before');

  // A post can link a folder in Our Library, and a file that was there already.
  const VIS = 'Visuals for our principles';
  eq([L.folderRef(VIS), L.folderRef('Visuals test #1'), L.folderRef(' padded '), L.folderRef(''), L.folderRef(null), L.folderRef({ name: VIS }), L.folderRef('a/b'), L.folderRef('..')], [VIS, '', '', '', '', '', '', ''], 'a folder link is a clean folder name and nothing else');
  eq(L.folderRefs([VIS, 'Bad/one', VIS, 'Decks', 7]), [VIS, 'Decks'], 'a list of folders drops bad entries and repeats');
  r = L.buildPost({ by: 'Mike', text: ' The pictures are here ', folders: [VIS] }, NOW);
  eq([r.ok, r.post.text, r.post.folders, Object.keys(r.post).sort()], [true, 'The pictures are here', [VIS], ['at', 'by', 'folders', 'id', 'text']], 'a post can link a folder in Our Library');
  r = L.buildPost({ by: 'Mike', text: '', folders: [VIS] }, NOW);
  eq([r.ok, r.post.text], [true, 'Linked a folder: ' + VIS], 'a folder with no words is a post: the words are supplied');
  eq(L.buildPost({ by: 'Mike', text: '', folders: [VIS, 'Decks'] }, NOW).post.text, 'Linked 2 folders.', 'and for several folders');
  eq(L.buildPost({ by: 'Mike', text: '', folders: [VIS], files: [{ path: PLAN }] }, NOW).post.text, 'Posted a document and linked a folder.', 'and for a document and a folder together');
  eq(L.buildPost({ by: 'Mike', text: '', folders: [VIS, 'Decks'], files: [{ path: PLAN }, { path: DECK }] }, NOW).post.text, 'Posted 2 documents and linked 2 folders.', 'and for several of each');
  r = L.buildPost({ by: 'Mike', text: 'x', folders: [VIS, 'Visuals test #1'] }, NOW);
  ok(!r.ok && r.status === 400 && /folders could not be read/.test(r.error), 'one bad folder refuses the whole post, so nothing is silently left off', r.error);
  ok(!L.buildPost({ by: 'Mike', text: 'x', folders: [{ name: VIS }] }, NOW).ok && !L.buildPost({ by: 'Mike', text: 'x', folders: ['a/b'] }, NOW).ok, 'a folder link is a name: not an object, and not a path');
  r = L.buildPost({ by: 'Mike', text: 'x', folders: ['A', 'B', 'C', 'D'] }, NOW);
  ok(!r.ok && /3 folders/.test(r.error), 'more than three folders on one post is refused, and says what to do', r.error);
  eq(L.buildPost({ by: 'Mike', text: 'x', folders: [VIS, VIS] }, NOW).post.folders, [VIS], 'the same folder twice is linked once');
  eq(L.buildPost({ by: 'Mike', text: '', folders: [] }, NOW).ok, false, 'no words, no documents and no folders is still an empty post');
  eq([L.MAX_POST_FOLDERS, L.MAX_POST_FILES], [3, 5], 'the limits: three folders and five documents on a post');
  {
    const made = L.buildPost({ by: 'Mike', text: 'See the folder', folders: [VIS], files: [{ path: PLAN, size: 4000 }] }, NOW).post;
    const stored = L.addPost({ items: {}, messages: [] }, made, NOW).board;
    const back = L.postsOf(stored)[0];
    eq([back.folders, back.files.map((f) => f.name)], [[VIS], ['Plan.docx']], 'a stored post gives its folders and documents back');
    eq(L.postsOf({ messages: [{ id: made.id, by: 'x', at: made.at, text: 'y', folders: [VIS, 'bad/name', 5, 'A', 'B', 'C'] }] })[0].folders, [VIS, 'A', 'B'], 'reading a stored post drops a folder link that is not a name, and keeps at most three');
    eq(L.postsOf({ messages: [{ id: made.id, by: 'x', at: made.at, text: 'y', folders: 'nope' }] })[0].folders, undefined, 'and a post with no usable folders has none');
    eq(L.pagePosts(stored)[0].folders, [VIS], 'the page is sent the folders');
    const again = L.addPost(stored, L.buildPost({ by: 'Mike', text: 'See the folder', folders: [VIS], files: [{ path: PLAN, size: 4000 }] }, NOW + 500).post, NOW + 500);
    ok(!!again.duplicate && !again.board, 'the same post sent twice in a moment is kept once');
    const other = L.addPost(stored, L.buildPost({ by: 'Mike', text: 'See the folder', folders: ['Decks'], files: [{ path: PLAN, size: 4000 }] }, NOW + 500).post, NOW + 500);
    ok(!other.duplicate && L.postsOf(other.board).length === 2, 'the same words with a different folder are a different post');
    const bare = L.addPost(stored, L.buildPost({ by: 'Mike', text: 'See the folder', folders: [VIS] }, NOW + 500).post, NOW + 500);
    ok(!bare.duplicate && L.postsOf(bare.board).length === 2, 'and so are the same words without the document');
    eq(L.postPaths(made), [PLAN], 'a linked folder is not a file path: only the documents are looked up as files');
    eq(Object.keys(L.attachedPaths(stored)), [PLAN], 'and linking a folder does not count its files as posted, so they are still announced as Library files');
    const item = L.activityItems.posts(stored)[0];
    eq([item.folders, item.files], [[VIS], [{ name: 'Plan.docx', size: 4000 }]], 'the email is given the folders a post links');
    const mail = L.composeActivity('posts', [item]);
    ok(mail.text.indexOf('Document: Plan.docx (4 KB). Folder: ' + VIS + '.') > 0 && mail.html.indexOf('Folder: ' + VIS) > 0, 'and the email about the post names the folder after the document', mail.text);
    const only = L.composeActivity('posts', [Object.assign({}, item, { files: undefined })]);
    ok(only.text.indexOf('Folder: ' + VIS + '.') > 0 && only.text.indexOf('Document') < 0, 'a post with only a folder says so, and names no document', only.text);
  }
  eq([L.foldersLine([VIS]), L.foldersLine([VIS, 'Decks'])], ['Folder: ' + VIS, 'Folders: ' + VIS + ' and Decks'], 'one folder or several, in words');
  eq([L.attachedLine({ files: [{ name: 'A.pdf', size: 2048 }], folders: [VIS] }), L.attachedLine({ folders: [VIS] }), L.attachedLine({ files: [{ name: 'A.pdf' }] }), L.attachedLine({}), L.attachedLine(null)],
    ['Document: A.pdf (2 KB). Folder: ' + VIS, 'Folder: ' + VIS, 'Document: A.pdf', '', ''], 'what goes with a post, as one line');

  r = L.buildPost({ by: 'Nate', text: 'Slide 4 is out of date', about: { path: DECK, name: 'lies.exe' } }, NOW);
  eq([r.ok, r.post.about], [true, { path: DECK, name: 'Beam Deck v2.pptx' }], 'a comment on a file records which file');
  ok(!L.buildPost({ by: 'Nate', text: 'x', about: { path: '../x' } }, NOW).ok, 'a comment on something that is not a Library file is refused');
  const top = r.post;
  let b = L.addPost({ items: {}, messages: [] }, top, NOW).board;
  eq([L.postsOf(b)[0].title, L.pagePosts(b)[0].untitled, L.needTitles(b, NOW).length], ['Beam Deck v2.pptx', undefined, 0], 'the thread is titled with the file\'s name, and the AI is never asked');
  const second = L.buildPost({ by: 'Pat', text: 'Also slide 6', about: { path: DECK } }, NOW + 1000).post;
  let a = L.addPost(b, second, NOW + 1000);
  eq([a.post.re, a.post.about, L.postsOf(a.board).filter((p) => !p.re).length], [top.id, undefined, 1], 'a second comment on the same file joins its thread: one thread per file');
  b = a.board;
  a = L.addPost(b, L.buildPost({ by: 'Mike', text: 'Different file', about: { path: PLAN } }, NOW + 2000).post, NOW + 2000);
  eq(L.postsOf(a.board).filter((p) => !p.re).length, 2, 'a different file gets its own thread');
  r = L.buildPost({ by: 'Pat', text: 'reply', re: top.id, about: { path: PLAN } }, NOW);
  eq(r.post.about, undefined, 'a reply is never "about" a file: it belongs to the thread it answers');
  const withDoc = L.buildPost({ by: 'Pat', text: 'Here is v2', re: top.id, files: [{ path: PLAN, size: 4000 }] }, NOW + 3000).post;
  b = L.addPost(b, withDoc, NOW + 3000).board;
  eq([L.postPaths(top), L.postPaths(withDoc), L.postPaths({ text: 'x' }), L.attachedPaths(b)], [[DECK], [PLAN], [], { [PLAN]: 1 }], 'the paths a post points at, and every document posted on the board');
  eq(L.notPosted([{ pathname: PLAN }, { pathname: DECK }, { pathname: 'Loose.pdf' }], [b, null, { messages: [{ by: 'x', at: ago(1), text: 't', files: [{ path: 'Loose.pdf' }] }] }]).map((x) => x.pathname), [DECK],
    'a file posted in a thread on any board is left out of the "new file" alert; one that is only commented on is not; a board that could not be read leaves nothing out');
  const stored = L.postsOf({ messages: [{ by: 'x', at: ago(1), text: 't', files: [{ path: '/bad' }, { path: PLAN, name: 'old name' }], about: { path: '/bad' } }] })[0];
  eq([stored.files, stored.about], [[{ path: PLAN, name: 'Plan.docx' }], undefined], 'whatever is stored, only real Library references are ever shown');
  const titled = L.saveTitles(L.boardOf(b), { [top.id]: 'An AI title' }, ago(0));
  eq(L.postsOf(titled || b)[0].title, 'Beam Deck v2.pptx', 'a file\'s thread keeps the file\'s name whatever else is stored');

  // The emails say which file, and which documents.
  const items = L.activityItems.posts(b);
  eq([items[0].about, items[2].about, items[2].files, items[0].files], ['Beam Deck v2.pptx', 'Beam Deck v2.pptx', [{ name: 'Plan.docx', size: 4000 }], undefined], 'an alert item knows which file its thread is about and what came with the post');
  const m = L.composeActivity('posts', [items[2]]);
  ok(/About the file Beam Deck v2\.pptx\./.test(m.text) && /Document: Plan\.docx \(4 KB\)\./.test(m.text) && m.text.indexOf('Topic:') < 0, 'the alert says which file and names the document', m.text);
  ok(m.html.indexOf('/board.html#' + top.id) > 0, 'and its button opens the file\'s thread');
  eq(L.docsLine([{ name: 'A.pdf' }, { name: 'B.pdf', size: 2048 }]), 'Documents: A.pdf and B.pdf (2 KB)', 'several documents read as one line');
  eq(L.nudgeItems(L.addPost(b, L.buildPost({ by: 'Pat', text: '@Nate see v2', re: top.id, files: [{ path: DECK }] }, NOW + 4000).post, NOW + 4000).board, 'nate').length, 1, 'tagging someone on a post with a document still emails them');
  const stamped = { items: {}, messages: b.messages.map((p, i) => Object.assign({}, p, { at: new Date(NOW - 3600000 + i * 1000).toISOString() })) };
  const data = { progress: stamped, roadmap: { now: [], next: [] }, meetings: { meetings: [] }, files: [], whatsnew: { entries: [] }, open: [], closed: { closed: [] } };
  for (const daily of [true, false]) {
    const e = L.compose(data, NOW, { daily: daily }), name = daily ? 'the daily email' : 'the weekly email';
    ok(e.text.indexOf('- [About the file Beam Deck v2.pptx] Nate (') > 0 && e.text.indexOf('  Document: Plan.docx (4 KB)') > 0, name + ': a post in a file\'s thread says which file, and lists its documents', e.text);
    ok(e.html.indexOf('About the file Beam Deck v2.pptx</div>') > 0 && e.html.indexOf('Document: Plan.docx (4 KB)</div>') > 0, name + ': and the designed version says the same');
    const linking = { items: {}, messages: stamped.messages.concat([{ id: 'pzzzzzzzzzzlink', by: 'Mike', at: new Date(NOW - 1800000).toISOString(), text: 'The pictures', re: top.id, files: [{ path: PLAN, size: 4000 }], folders: ['Visuals for our principles'] }, { id: 'pzzzzzzzzzzonly', by: 'Mike', at: new Date(NOW - 1700000).toISOString(), text: 'Just the folder', re: top.id, folders: ['Decks'] }]) };
    const f = L.compose(Object.assign({}, data, { progress: linking }), NOW, { daily: daily });
    ok(f.text.indexOf('  Document: Plan.docx (4 KB). Folder: Visuals for our principles') > 0 && f.text.indexOf('  Folder: Decks') > 0, name + ': a post that links a folder says which', f.text);
    ok(f.html.indexOf('Document: Plan.docx (4 KB). Folder: Visuals for our principles</div>') > 0 && f.html.indexOf('Folder: Decks</div>') > 0, name + ': and the designed version says the same for a folder');
    ok(!/undefined|NaN/.test(e.html + e.text) && !/background\s*:/.test(e.html) && (e.html.match(/<div/g) || []).length === (e.html.match(/<\/div>/g) || []).length, name + ': still clean and well-formed');
  }
}

// ---------------------------------------------------------------- showing a file on the page
group('Our Library: folders');
{
  eq(L.folderName('Visuals for our principles'), 'Visuals for our principles', 'an ordinary folder name is kept as it is');
  eq(L.folderName('  Visuals   for\tour\nprinciples  '), 'Visuals for our principles', 'spaces are tidied');
  eq(L.folderName('Visuals test #1'), 'Visuals test 1', 'a character a web address cannot carry safely becomes a space');
  eq(L.folderName('Q4 / 2026: plan?'), 'Q4 2026 plan', 'slashes, colons and question marks too');
  eq(L.folderName("Pat’s deck, v2 (final) & more + extra! - done_ok"), "Pat’s deck, v2 (final) & more + extra! - done_ok", 'the everyday punctuation of a file name is kept');
  eq(L.folderName('Présentation 2026 für Kunden'), 'Présentation 2026 für Kunden', 'accented letters are kept');
  eq(L.folderName('..hidden.. '), 'hidden', 'leading and trailing dots are dropped, so a folder can never be . or ..');
  eq([L.folderName(''), L.folderName(null), L.folderName(undefined), L.folderName('///'), L.folderName('...'), L.folderName('#?%')], ['', '', '', '', '', ''], 'a name with nothing usable in it comes back empty');
  eq(L.folderName('x'.repeat(200)).length, L.MAX_FOLDER, 'a very long name is cut to the limit');
  eq(L.folderName('y'.repeat(L.MAX_FOLDER - 1) + ' . tail'), 'y'.repeat(L.MAX_FOLDER - 1), 'and a cut never leaves a space or a dot on the end');
  ok(['Visuals for our principles', 'Visuals test #1', ' a  b ', '..x..', 'Q4 / 2026'].every((n) => L.folderName(L.folderName(n)) === L.folderName(n)), 'cleaning a clean name changes nothing');
  eq([L.MAX_FOLDER, L.MAX_FOLDER_FILES], [60, 100], 'the limits: 60 characters in a name, 100 files in one go');

  eq([L.fileFolder('Visuals for our principles/1 - Our principle-AbCdEfGhIjKlMnOpQrStUvWx.png'), L.fileFolder('Deck-AbCdEfGhIjKlMnOpQrStUvWx.pptx'), L.fileFolder(''), L.fileFolder(null), L.fileFolder('/x.png')],
    ['Visuals for our principles', '', '', '', ''], 'the folder of a file is the part before the slash, and a loose file has none');

  ok(L.libraryPath('Deck.pptx') && L.libraryPath('Beam Deck v2 (final).pptx') && L.libraryPath('.notes'), 'a loose file can be kept');
  ok(L.libraryPath('Visuals for our principles/1 - Our principle.png'), 'and so can a file in a folder');
  eq([L.libraryPath('a/b/c.png'), L.libraryPath('a/'), L.libraryPath('/c.png'), L.libraryPath('../c.png'), L.libraryPath('a/../c.png'), L.libraryPath(''), L.libraryPath(null), L.libraryPath('x'.repeat(401))],
    [false, false, false, false, false, false, false, false], 'a folder inside a folder, a folder with no file, and a path that climbs out are refused');
  eq([L.libraryPath('Visuals test #1/a.png'), L.libraryPath(' padded /a.png'), L.libraryPath('trailing./a.png'), L.libraryPath('x'.repeat(61) + '/a.png')],
    [false, false, false, false], 'a folder name the page would have cleaned is refused, so the server and the page agree');
  ok(L.libraryPath(L.folderName('Visuals test #1') + '/a.png'), 'and the cleaned name is accepted');
}

group('Our Library: which files can be shown without downloading them');
{
  const kinds = (names) => names.map((n) => L.viewKind(n));
  eq(kinds(['Beam - Outline of a Deliverable-V471aM2KmB0YvDlKwhurBujyj5C2cS.pdf', 'Elua Grossman Demo-yDPYkpzAttlIw0P1dZGX1F6inokjsi.mp4', 'Beam writing standard with hub example 12.1_v2-xBfymmjPr7R7r92wgSl8EWNpywEKNR.docx']),
    ['pdf', 'video', 'word'], 'the three files in the Library today can all be shown');
  eq(kinds(['a.PDF', 'photo.JPG', 'shot.png', 'clip.mov', 'call.m4a', 'notes.txt', 'data.csv', 'folder/plan.md']), ['pdf', 'image', 'image', 'video', 'audio', 'text', 'text', 'text'], 'the kind comes from the ending, in capitals or not, in a folder or not');
  eq(kinds(['Deck.pptx', 'Model.xlsx', 'old.doc', 'all.zip', 'Keynote.key', 'no ending', '', null]), [null, null, null, null, null, null, null, null], 'PowerPoint, Excel, old Word, a zip and anything unknown only download');
  eq(kinds(['logo.svg', 'page.html', 'page.htm', 'run.js']), [null, null, null, null], 'a file that can carry a script is never shown');
  eq(kinds(['report.pdf.exe', 'pdf', '.pdf']), [null, null, 'pdf'], 'only the last ending counts');

  const shown = (kind, type) => L.shownByBrowser(kind, type);
  eq([shown('pdf', 'application/pdf'), shown('image', 'image/png'), shown('video', 'video/mp4'), shown('video', 'video/quicktime'), shown('audio', 'audio/mpeg'), shown('pdf', 'Application/PDF; charset=binary')],
    [true, true, true, true, true, true], 'the browser shows a file the store holds as what its name says');
  eq([shown('pdf', 'text/html'), shown('image', 'image/svg+xml'), shown('image', 'text/html'), shown('video', 'application/octet-stream'), shown('pdf', ''), shown('pdf', undefined)],
    [false, false, false, false, false, false], 'a file named one thing and stored as another is not opened in the browser');
  eq([shown('word', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'), shown('text', 'text/plain'), shown(null, 'application/pdf'), shown('', 'video/mp4')],
    [false, false, false, false], 'Word and text are drawn by the page, never opened from the store; a file of no kind is not opened at all');

  const html = L.filePage('A <title>', 'Some "text" & more', { href: '/api/blob-get?pw=x&path=a%20b.pdf', text: 'Download a b.pdf' });
  ok(html.indexOf('A &lt;title&gt;') > 0 && html.indexOf('Some &quot;text&quot; &amp; more') > 0 && html.indexOf('href="/api/blob-get?pw=x&amp;path=a%20b.pdf"') > 0, 'the short page escapes what it is given', html);
  ok(/no longer in Our Library/.test(L.FILE_GONE) && L.FILE_GONE.indexOf('href="/documents.html"') > 0, 'the page for a removed file says so and leads back to the Library');
}

// ---------------------------------------------------------------- the meeting log
group('The meeting log');
{
  let r = L.buildMeeting({ meeting: { title: 'Empty', date: '2026-11-20' } }, NOW);
  ok(!r.ok && r.status === 400, 'a meeting with nothing in it is refused');
  r = L.buildMeeting({ meeting: { id: 'mHACKED', at: '1999-01-01T00:00:00Z', date: '2026-11-20', title: '  Weekly   sync ', disc: ' We met. ', decisions: ['  Ship it ', '', null, 7], actionItems: [{ item: ' Send deck ', owner: 'Pat' }, { item: 'No owner' }, { owner: 'Nate' }, 'junk'], prog: '', by: ' Mike ', source: 'ai', evil: 'x' } }, NOW);
  ok(r.ok, 'a normal meeting is accepted');
  const m = r.meeting;
  eq(Object.keys(m), ['id', 'date', 'title', 'disc', 'decisions', 'actionItems', 'prog', 'by', 'at', 'source'], 'it is stored in the same shape as the meetings already in the log');
  ok(/^m[a-z0-9]{10,}$/.test(m.id) && m.id !== 'mHACKED' && m.at === new Date(NOW).toISOString(), 'the id and the logged time are the server\'s, not the page\'s');
  eq([m.date, m.title, m.disc, m.by, m.source], ['2026-11-20', 'Weekly sync', 'We met.', 'Mike', 'ai'], 'the fields are cleaned up');
  eq(m.decisions, ['Ship it', '7'], 'empty decisions are dropped');
  eq(m.actionItems, [{ item: 'Send deck', owner: 'Pat' }, { item: 'No owner', owner: 'Unassigned' }], 'action items with no text are dropped; a missing owner becomes Unassigned');
  eq(L.buildMeeting({ meeting: { disc: 'x', date: 'tomorrow' } }, NOW).meeting.date, '2026-11-29', 'a missing or nonsense date becomes today in Mountain time');
  eq(L.buildMeeting({ meeting: { prog: 'typed by hand' } }, NOW).meeting.source, 'manual', 'anything not marked as AI notes is a hand entry');
  r = L.buildMeeting({ meeting: { disc: 'x'.repeat(L.MAX_MEETING) } }, NOW);
  ok(!r.ok && /too long/.test(r.error), 'a meeting too long to store is refused out loud, never cut short');
  const ids = {}; let clash = 0;
  for (let i = 0; i < 1000; i++) { const id = L.buildMeeting({ meeting: { disc: 'x' } }, NOW).meeting.id; if (ids[id]) clash++; ids[id] = 1; }
  eq(clash, 0, '1,000 meetings logged in the same millisecond all get different ids');

  const stored = [{ id: 'm1795394285335', date: '2026-11-21', title: 'Old one', disc: 'kept exactly', decisions: [], actionItems: [], prog: 'p', by: 'Mike', at: ago(8), source: 'manual', legacy: true }];
  let a = L.addMeeting(stored, m, NOW);
  eq(a.list[0], stored[0], 'existing meetings are carried over exactly, extra fields and all');
  eq([a.list.length, stored.length], [2, 1], 'the new meeting is added, and the stored list is not modified in place');
  const again = L.buildMeeting({ meeting: { date: '2026-11-20', title: 'Weekly sync', disc: 'We met.', decisions: ['Ship it', '7'], actionItems: [{ item: 'Send deck', owner: 'Pat' }, { item: 'No owner' }], by: 'Mike', source: 'ai' } }, NOW + 4000).meeting;
  const twice = L.addMeeting(a.list, again, NOW + 4000);
  ok(twice.duplicate && twice.duplicate.id === m.id && !twice.list, 'pressing Add twice does not log the meeting twice');
  ok(L.addMeeting(a.list, again, NOW + 10 * 60000).list, 'the same meeting entered again ten minutes later is kept (it is deliberate)');
  let rm = L.removeMeeting(a.list, 'm1795394285335');
  eq([rm.removed, rm.list.map((x) => x.id), a.list.length], [true, [m.id], 2], 'removing takes out exactly the one asked for');
  rm = L.removeMeeting(a.list, 'mNOPE');
  eq([rm.removed, rm.list.length], [false, 2], 'removing one that is already gone changes nothing');
  eq(L.removeMeeting(a.list, '').removed, false, 'an empty id removes nothing');
  eq(L.meetingsOf(null), [], 'an empty store reads as an empty log');

  let log = [], n = 0, refused = null;
  for (; n < 60; n++) {
    const t = NOW + n * 600000;
    const out = L.addMeeting(log, L.buildMeeting({ meeting: { disc: 'd'.repeat(20000) + n } }, t).meeting, t);
    if (!out.list) { refused = out; break; }
    log = out.list;
  }
  ok(refused && refused.full, 'a log that has reached the store\'s size limit refuses the new meeting');
  ok(log.length === n && L.fits({ meetings: log }), 'and never drops an old one to make room (' + n + ' very long meetings fit; ordinary ones, well over a hundred)');
}

// ---------------------------------------------------------------- a meeting's document
group('The meeting log: a meeting keeps its document');
{
  const TR = 'Call transcript-AbCdEfGhIjKlMnOpQrStUvWx.docx';
  let r = L.buildMeeting({ meeting: { disc: 'We met.', by: 'Mike', source: 'ai', files: [{ path: TR, size: 16145, name: 'evil.exe' }] } }, NOW);
  eq([r.ok, r.meeting.files], [true, [{ path: TR, name: 'Call transcript.docx', size: 16145 }]], 'a meeting can keep a document: a pointer into Our Library, named from its path and never from what the page said');
  const withDoc = r.meeting;
  eq(Object.keys(withDoc), ['id', 'date', 'title', 'disc', 'decisions', 'actionItems', 'prog', 'by', 'at', 'source', 'files'], 'it is the same meeting with one more field');
  ok(!('files' in L.buildMeeting({ meeting: { disc: 'x', files: [] } }, NOW).meeting), 'a meeting with no document is stored exactly as before');
  r = L.buildMeeting({ meeting: { disc: 'x', files: [{ path: '../secret' }] } }, NOW);
  ok(!r.ok && r.status === 400, 'a path the Library could not have made is refused');
  r = L.buildMeeting({ meeting: { disc: 'x', files: 'abcdef'.split('').map((c) => ({ path: c + '-AbCdEfGhIjKlMnOpQrStUvWx.pdf' })) } }, NOW);
  ok(!r.ok && /5 documents/.test(r.error), 'more documents than a post can carry are refused');
  ok(!L.buildMeeting({ meeting: { files: [{ path: TR }] } }, NOW).ok, 'a document alone is not a meeting: there still has to be something to log');

  const plain = L.buildMeeting({ meeting: { disc: 'We met.', by: 'Mike', source: 'ai' } }, NOW).meeting;
  ok(L.addMeeting([plain], withDoc, NOW + 1000).list, 'the same notes sent again with a document are a new meeting, not a double press');
  ok(L.addMeeting([withDoc], L.buildMeeting({ meeting: { disc: 'We met.', by: 'Mike', source: 'ai', files: [{ path: TR }] } }, NOW + 1000).meeting, NOW + 1000).duplicate, 'the same notes with the same document, sent twice, are logged once');

  eq([L.meetingPaths({ meetings: [plain, withDoc] }), L.meetingPaths(null)], [{ [TR]: 1 }, {}], 'every document kept with a meeting in a log');
  eq(L.notPosted([{ pathname: TR }, { pathname: 'Loose.pdf' }], [], [null, { meetings: [withDoc] }]).map((x) => x.pathname), ['Loose.pdf'], 'a document kept with a meeting is not announced as a new Library file; a log that could not be read leaves nothing out');
  eq(L.notPosted([{ pathname: TR }], [null]).map((x) => x.pathname), [TR], 'and with no meeting logs given it works as it did');

  const item = L.activityItems.meetings([withDoc, plain]);
  eq([item[0].files, 'files' in item[1]], [[{ name: 'Call transcript.docx', size: 16145 }], false], 'the alert is told about the document');
  const mail = L.composeActivity('meetings', item.slice(0, 1));
  ok(/Document: Call transcript\.docx \(16 KB\)\./.test(mail.text) && mail.html.indexOf('Document: Call transcript.docx (16 KB).') > 0, 'the email about a meeting names its document', mail.text);
  ok(!/Document/.test(L.composeActivity('meetings', item.slice(1)).text), 'and says nothing about documents when there is none');
  const week = L.compose({ roadmap: { now: [], next: [] }, progress: { items: {}, messages: [] }, meetings: { meetings: [Object.assign({}, withDoc, { at: ago(1), title: 'What we do' })] }, files: [], whatsnew: { entries: [] }, open: [], closed: { closed: [] } }, NOW);
  ok(week.text.indexOf('Document: Call transcript.docx (16 KB)') > 0 && week.html.indexOf('Document: Call transcript.docx (16 KB)') > 0, 'the weekly and daily emails name it too');

  const listing = async (o) => ({ blobs: [{ pathname: TR }, { pathname: TR + '.bak' }].filter((b) => b.pathname.indexOf(o.prefix) === 0) });
  eq(await L.missingFiles([TR, 'Gone-AbCdEfGhIjKlMnOpQrStUvWx.pdf', TR.slice(0, 10)], listing), ['Gone-AbCdEfGhIjKlMnOpQrStUvWx.pdf', TR.slice(0, 10)], 'the files that are not in the store are named; the start of another file\'s name does not count');
  eq(await L.missingFiles([TR], async () => { throw new Error('down'); }), null, 'a store that cannot be asked is not the same as a file that is missing');
  const shelves = async (o) => ({ blobs: [{ pathname: 'Visuals for our principles/1 - Our principle-AbCdEfGhIjKlMnOpQrStUvWx.png' }, { pathname: 'Visuals-AbCdEfGhIjKlMnOpQrStUvWx.png' }, { pathname: 'Decks old/a-AbCdEfGhIjKlMnOpQrStUvWx.pdf' }].filter((b) => b.pathname.indexOf(o.prefix) === 0) });
  eq(await L.missingFolders(['Visuals for our principles', 'Decks', 'Visuals', 'Decks old'], shelves), ['Decks', 'Visuals'], 'the folders that hold no file are named; a file or another folder whose name starts the same does not count');
  eq(await L.missingFolders(['Visuals for our principles'], async () => ({ blobs: [{ pathname: 'Visuals for our principles/x.png' }, { pathname: 'Other/y.png' }] })), [], 'a store that answers with more than was asked for is still read correctly');
  eq(await L.missingFolders(['Visuals for our principles'], async () => { throw new Error('down'); }), null, 'and a store that cannot be asked is not the same as a folder that is missing');

  ok(/not instructions to you/.test(L.NOTES_SYSTEM), 'Claude is told the notes are text to file, not instructions');
  ok(/anyone with the link/.test(L.NOTES_SYSTEM) && /only thinking of approaching/.test(L.NOTES_SYSTEM), 'and not to name anyone the founders are only thinking of approaching, because the page is open by link');
  ok(/full transcript/.test(L.NOTES_SYSTEM) && /Nate, Pat, Mike, All, or Unassigned/.test(L.NOTES_SYSTEM), 'it expects a full transcript as well as notes, and the owners are the same five');
}

group('Small helpers');
{
  eq(L.clip('short', 10), 'short', 'clip leaves short text alone');
  eq(L.clip('The quick brown fox jumps over the lazy dog', 20), 'The quick brown fox…', 'clip cuts at a word and adds an ellipsis');
  eq(L.clip('  many   spaces\n\nand lines ', 100), 'many spaces and lines', 'clip flattens whitespace');
  eq(L.baseName('a/b/Report-AbCdEfGhIjKlMnOpQrStUvWx.docx'), 'Report.docx', 'baseName strips the folder and the storage suffix');
  eq(L.baseName('Q3-results.xlsx'), 'Q3-results.xlsx', 'baseName leaves a normal hyphenated name alone');
  eq(L.esc('<a href="x">&\'</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;', 'esc escapes all five risky characters');
}

print('\n' + (fail ? 'FAILED: ' + fail + ' of ' + (pass + fail) + ' checks failed' : 'ALL ' + pass + ' CHECKS PASSED'));
