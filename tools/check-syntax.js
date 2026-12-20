// Syntax-checks every script in the hub before a deploy: the server functions, hub.js,
// the inline <script> blocks in each page, and the two JSON data files. Run from the
// repo root with the JavaScript engine that ships with macOS (there is no Node here):
//
//   cd hub && /System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc tools/check-syntax.js
//
// A syntax error in a page script silently breaks that page; one in a server function
// takes the endpoint down. This catches both before they ship.
var bad = 0, checked = 0;
function report(ok, what, err) { checked++; if (!ok) bad++; print((ok ? '  ok    ' : '  FAIL  ') + what + (err ? '   -> ' + err : '')); }

['api/board.js', 'api/meetings.js', 'api/feedback.js', 'api/outbox.js', 'api/digest.js', 'api/parse-notes.js', 'api/blob-upload.js', 'api/blob-list.js', 'api/blob-delete.js', 'api/blob-get.js', 'api/blob-view.js',
 'api/_lib/logic.js', 'api/_lib/store.js', 'api/_lib/mail.js', 'api/_lib/alerts.js', 'api/_lib/week.js', 'api/_lib/titles.js', 'tools/test-logic.js', 'tools/test-store.js', 'tools/run-tests.mjs'].forEach(function (f) {
  try { checkModuleSyntax(readFile(f)); report(true, f); } catch (e) { report(false, f, String(e)); }
});

try { checkSyntax('hub.js'); report(true, 'hub.js'); } catch (e) { report(false, 'hub.js', String(e)); }

['guide.html', 'index.html', 'progress.html', 'board.html', 'documents.html', 'meetings.html', 'build.html', 'real.html'].forEach(function (page) {
  var html = readFile(page), re = /<script([^>]*)>([\s\S]*?)<\/script>/g, m, n = 0;
  while ((m = re.exec(html))) {
    if (/\bsrc=/.test(m[1])) continue;
    n++;
    var isModule = /type="module"/.test(m[1]);
    try {
      if (isModule) checkModuleSyntax(m[2]); else new Function(m[2]);
      report(true, page + ' inline script ' + n + (isModule ? ' (module)' : ''));
    } catch (e) { report(false, page + ' inline script ' + n, String(e)); }
  }
  report(/<script src="hub\.js" defer><\/script>\s*<\/body>/.test(html), page + ' loads hub.js last');
  report((html.match(/<div/g) || []).length === (html.match(/<\/div>/g) || []).length, page + ' divs balanced');
});

['whatsnew.json', 'roadmap.json', 'real.json', 'vercel.json', 'package.json'].forEach(function (f) {
  try { JSON.parse(readFile(f)); report(true, f + ' is valid JSON'); } catch (e) { report(false, f, String(e)); }
});

// The changelog drives auto-clean, so its shape matters as much as its syntax.
try {
  var cl = JSON.parse(readFile('whatsnew.json'));
  var idShape = /^f[a-z0-9]{6,24}$/;
  var problems = [];
  if (!Array.isArray(cl.entries)) problems.push('"entries" must be a list');
  if (!Array.isArray(cl.declined)) problems.push('"declined" must be a list');
  (cl.entries || []).forEach(function (e, i) {
    if (!e.title) problems.push('entry ' + i + ' has no title');
    if (!e.builtBy || typeof e.builtBy !== 'string') problems.push('entry ' + i + ' ("' + (e.title || '') + '") has no "builtBy": add the first name of the founder whose Claude made this change (Nate, Pat or Mike)');
    if (isNaN(Date.parse(e.at))) problems.push('entry ' + i + ' has no valid "at" date');
    if (Date.parse(e.at) > Date.now() + 3600000) problems.push('entry ' + i + ' is dated in the future, so the email would skip it');
    (e.resolves || []).forEach(function (id) { if (!idShape.test(id)) problems.push('entry ' + i + ' resolves "' + id + '", which is not a suggestion id'); });
  });
  (cl.declined || []).forEach(function (id) { if (!idShape.test(id)) problems.push('declined "' + id + '" is not a suggestion id'); });
  report(problems.length === 0, 'whatsnew.json has the shape auto-clean expects', problems.join('; '));
  var rm = JSON.parse(readFile('roadmap.json'));
  var ids = (rm.now || []).concat(rm.next || []).map(function (x) { return x.id; });
  report(ids.length > 0 && ids.every(Boolean) && new Set(ids).size === ids.length, 'roadmap.json steps each have a unique id');
} catch (e) { report(false, 'data file shape', String(e)); }

// Making Things Real: the list the button at the top right and real.html both read. A
// suggestion's id is what a link to it carries, so each must be unique and fit in an
// address; its folder is a folder in Our Library, so it must be a name folderName() in
// hub.js and logic.js would leave alone.
try {
  var real = JSON.parse(readFile('real.json'));
  var rp = [], seen = {};
  var idOk = /^[a-z0-9][a-z0-9-]{0,39}$/, folderOk = /^[\p{L}\p{N}\-_,'’&()+!](?:[\p{L}\p{N} \-_.,'’&()+!]{0,58}[\p{L}\p{N}\-_,'’&()+!])?$/u;
  if (!Array.isArray(real.items)) rp.push('"items" must be a list');
  (real.items || []).forEach(function (it, i) {
    if (!it || !idOk.test(it.id || '')) rp.push('item ' + i + ' needs an "id" of small letters, numbers and dashes');
    else if (seen[it.id]) rp.push('the id "' + it.id + '" is used twice'); else seen[it.id] = 1;
    if (!it || !it.name || typeof it.name !== 'string') rp.push('item ' + i + ' has no "name"');
    if (it && it.suggestions !== undefined && !Array.isArray(it.suggestions)) rp.push('item ' + i + ': "suggestions" must be a list');
    ((it && Array.isArray(it.suggestions)) ? it.suggestions : []).forEach(function (s, j) {
      var at = 'item ' + i + ' suggestion ' + j;
      if (!s || !idOk.test(s.id || '')) rp.push(at + ' needs an "id" of small letters, numbers and dashes');
      else if (seen[s.id]) rp.push('the id "' + s.id + '" is used twice'); else seen[s.id] = 1;
      if (!s || !s.by || typeof s.by !== 'string') rp.push(at + ' has no "by": the first name of the founder whose suggestion it is');
      if (!s || typeof s.folder !== 'string' || !folderOk.test(s.folder) || /  /.test(s.folder)) rp.push(at + ' needs a "folder": the name of its folder in Our Library, exactly as it is there');
    });
  });
  report(rp.length === 0, 'real.json has the shape Making Things Real expects', rp.join('; '));
} catch (e) { report(false, 'real.json shape', String(e)); }

print('\n' + (bad ? 'FAILED: ' + bad + ' of ' + checked + ' checks failed' : 'ALL ' + checked + ' CHECKS PASSED'));
