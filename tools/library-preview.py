#!/usr/bin/env python3
# Try Our Library (documents.html) with test files, without touching the real Library.
#
#   python3 tools/library-preview.py <folder of test files>
#   then open http://localhost:8765/documents.html
#
# The Library has no sandbox, and the real page must not be opened in a browser to test. This
# stands in for it. Nothing here reaches the live site.
#
#   port 8765  the pages from this working copy, with the Library's endpoints answered here
#              from the folder: /api/blob-list, /api/blob-view, /api/blob-get, and /api/board
#              with one two-comment thread on the first PDF. A folder inside the test folder
#              is a folder in the Library. Adding and removing work on the test folder itself:
#              the Library page is served with BeamLibrary.upload swapped for one that hands
#              the file to /api/_put here, and /api/blob-delete removes it. So give it a
#              scratch folder, never one whose files matter.
#   port 8766  stands in for the file store: a different web address from the pages, sending
#              the headers the real store sends (inline, the same content-security-policy,
#              byte ranges), so View behaves as it does live.
#
# Name the test files as the store does, with a 30-character suffix before the ending
# ("Test Plan-AbCdEfGhIjKlMnOpQrStUvWxYz0123.pdf"), so the name shown is worked out the real
# way. A file listed but not there ("Removed Photo") is added to show what a missing file does.
#
#   /documents-test.html   the same page with the password gate already passed, for a browser
#                          that cannot be driven (a headless Chrome taking a picture)
#   /api/_extra?path=P&to=URL   lists one more file, P, whose View goes to URL. Point it at the
#                          live /api/blob-view of a real file to see the real store behind View.
#
# KIND below repeats viewKind in api/_lib/logic.js for the endings worth testing. The real
# list comes from logic.js; keep the two in step.
import json, os, re, sys, threading, urllib.parse, mimetypes, random, string, time
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler, BaseHTTPRequestHandler

HUB = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FILES = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else ''
STORE = 'http://127.0.0.1:8766'
KIND = {'pdf': 'pdf', 'png': 'image', 'jpg': 'image', 'jpeg': 'image', 'gif': 'image', 'webp': 'image', 'mp4': 'video', 'mov': 'video', 'webm': 'video',
        'mp3': 'audio', 'm4a': 'audio', 'wav': 'audio', 'txt': 'text', 'md': 'text', 'csv': 'text', 'docx': 'word'}
BROWSER = ('pdf', 'image', 'video', 'audio')
GONE = 'Removed Photo-AbCdEfGhIjKlMnOpQrStUvWxYz0123.png'
EXTRA = {}

# What stands in for BeamLibrary.upload on the Library page here: the same call, the same
# answer, with the file handed to /api/_put on this server and not to the real store.
STAND_IN = '''<script>
window.addEventListener('load', function () {
  var L = window.BeamLibrary; if (!L) return;
  L.upload = function (file, onProgress, folder) {
    var dir = L.folderName(folder);
    return fetch('/api/_put?folder=' + encodeURIComponent(dir) + '&name=' + encodeURIComponent(file.name), { method: 'POST', body: file })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'the stand-in store refused it'); return j; }); })
      .then(function (j) { if (onProgress) onProgress(100); return { path: j.pathname, name: L.name(j.pathname), size: file.size, url: j.url, folder: L.folder(j.pathname) }; });
  };
});
</script>'''

def kind(name): return KIND.get(name.rsplit('.', 1)[-1].lower())
# The file a path in the Library stands for, or None if the path would leave the test folder.
def inside(rel):
    p = os.path.normpath(os.path.join(FILES, rel))
    return p if p.startswith(FILES + os.sep) else None
# Every file, by its path in the Library: "name", or "folder/name" for one level of folders.
def names():
    out = []
    for n in sorted(os.listdir(FILES)):
        p = os.path.join(FILES, n)
        if n.startswith('.'): continue
        if os.path.isfile(p): out.append(n)
        elif os.path.isdir(p): out += [n + '/' + m for m in sorted(os.listdir(p)) if not m.startswith('.') and os.path.isfile(os.path.join(p, m))]
    return out
def stamp(p): return time.strftime('%Y-%m-%dT%H:%M:%S.000Z', time.gmtime(os.path.getmtime(p)))
def listing():
    out = [{'url': STORE + '/' + urllib.parse.quote(n), 'pathname': n, 'size': os.path.getsize(os.path.join(FILES, n)), 'uploadedAt': stamp(os.path.join(FILES, n)), 'view': kind(n), 'folder': n.split('/')[0] if '/' in n else ''} for n in names()]
    out.append({'url': STORE + '/gone', 'pathname': GONE, 'size': 1234, 'uploadedAt': '2026-12-01T10:00:00.000Z', 'view': 'image', 'folder': ''})
    out += [{'url': EXTRA[p], 'pathname': p, 'size': 0, 'uploadedAt': '2026-12-01T10:00:00.000Z', 'view': kind(p), 'folder': ''} for p in EXTRA]
    return sorted(out, key=lambda f: f['uploadedAt'], reverse=True)      # newest first, as the real list is
def board():
    pdfs = [n for n in names() if kind(n) == 'pdf']
    if not pdfs: return {'items': {}, 'people': [], 'messages': []}
    return {'items': {}, 'people': [], 'messages': [
        {'id': 'ptest0000001', 'by': 'Pat', 'at': '2026-12-03T10:00:00.000Z', 'text': 'Page 2 needs a rewrite', 'about': {'path': pdfs[0]}},
        {'id': 'ptest0000002', 'by': 'Nate', 'at': '2026-12-04T10:00:00.000Z', 'text': 'Agreed', 're': 'ptest0000001'}]}

class Hub(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=HUB, **k)
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store'); super().end_headers()
    def _send(self, code, ctype, data, extra=()):
        self.send_response(code); self.send_header('content-type', ctype); self.send_header('content-length', str(len(data)))
        for k, v in extra: self.send_header(k, v)
        self.end_headers(); self.wfile.write(data)
    def _json(self, code, obj): self._send(code, 'application/json', json.dumps(obj).encode())
    def _page(self, code, text): self._send(code, 'text/html; charset=utf-8', ('<!doctype html><meta charset="utf-8"><body style="font-family:sans-serif;padding:40px"><h1>' + text + '</h1></body>').encode())
    def _to(self, url): self.send_response(302); self.send_header('location', url); self.end_headers()
    def do_GET(self):
        u = urllib.parse.urlparse(self.path); q = urllib.parse.parse_qs(u.query)
        path = (q.get('path') or [''])[0]; local = (path and inside(path)) or os.path.join(FILES, '.not-there')
        if u.path in ('/documents.html', '/documents-test.html'):
            html = open(os.path.join(HUB, 'documents.html'), encoding='utf-8').read()
            cut = html.rindex('</body>')      # the last one: the page's script has a "</body>" of its own inside a string
            html = html[:cut] + STAND_IN + html[cut:]
            if u.path == '/documents-test.html': html = html.replace('<head>', "<head><script>localStorage.setItem('bb-docs-gate2','ok')</script>", 1)
            return self._send(200, 'text/html; charset=utf-8', html.encode())
        if not u.path.startswith('/api/'): return super().do_GET()
        if u.path == '/api/blob-list': return self._json(200, {'files': listing()})
        if u.path == '/api/board': return self._json(200, board())
        if u.path == '/api/_extra': EXTRA[path] = (q.get('to') or [''])[0]; return self._json(200, {'ok': True})
        if u.path == '/api/blob-view':
            if path in EXTRA: return self._to(EXTRA[path])
            if not os.path.isfile(local): return self._page(404, 'That file is no longer in Our Library')
            if kind(path) not in BROWSER: return self._page(415, 'This file cannot be shown in the browser')
            return self._to(STORE + '/' + urllib.parse.quote(path) + '?signed=1')
        if u.path == '/api/blob-get':
            if not os.path.isfile(local): return self._page(404, 'That file is no longer in Our Library')
            return self._send(200, mimetypes.guess_type(local)[0] or 'application/octet-stream', open(local, 'rb').read(), [('content-disposition', 'attachment; filename="download"')])
        return self._json(404, {'error': 'not answered by library-preview.py'})
    def do_POST(self):
        u = urllib.parse.urlparse(self.path); q = urllib.parse.parse_qs(u.query)
        if u.path == '/api/_put':        # the stand-in for an upload: the file goes into the test folder, named as the store would name it
            folder = (q.get('folder') or [''])[0]; stem, ext = os.path.splitext(os.path.basename((q.get('name') or ['file'])[0]))
            rel = (folder + '/' if folder else '') + stem + '-' + ''.join(random.choice(string.ascii_letters + string.digits) for _ in range(30)) + ext
            p = inside(rel)
            if not p or '/' in folder or folder.startswith('.'): return self._json(400, {'error': 'The Library cannot keep a file under that name.'})
            os.makedirs(os.path.dirname(p), exist_ok=True)
            with open(p, 'wb') as f: f.write(self.rfile.read(int(self.headers.get('content-length') or 0)))
            return self._json(200, {'pathname': rel, 'url': STORE + '/' + urllib.parse.quote(rel)})
        if u.path == '/api/blob-delete':
            url = (q.get('url') or [''])[0]
            p = inside(urllib.parse.unquote(url[len(STORE) + 1:])) if url.startswith(STORE + '/') else None
            if p and os.path.isfile(p):
                os.remove(p); d = os.path.dirname(p)
                if d != FILES and not [n for n in os.listdir(d) if not n.startswith('.')]:      # an emptied folder goes with its last file
                    for n in os.listdir(d): os.remove(os.path.join(d, n))
                    os.rmdir(d)
            return self._json(200, {'ok': True})
        self._json(404, {'error': 'not answered by library-preview.py'})
    def log_message(self, fmt, *args): sys.stderr.write('pages %s %s\n' % (self.command, self.path[:90]))

class Store(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    def do_GET(self):
        u = urllib.parse.urlparse(self.path); p = inside(urllib.parse.unquote(u.path).lstrip('/'))
        if not p or not os.path.isfile(p) or 'signed=1' not in u.query:
            self.send_response(404); self.send_header('content-length', '0'); self.end_headers(); return
        size = os.path.getsize(p); start, end, code = 0, size - 1, 200
        m = re.match(r'bytes=(\d*)-(\d*)$', self.headers.get('range') or '')
        if m and (m.group(1) or m.group(2)):
            if m.group(1): start = int(m.group(1)); end = int(m.group(2)) if m.group(2) else size - 1
            else: start = max(0, size - int(m.group(2)))
            end = min(end, size - 1); code = 206
        with open(p, 'rb') as f: f.seek(start); data = f.read(end - start + 1)
        self.send_response(code)
        for k, v in (('accept-ranges', 'bytes'), ('access-control-allow-origin', '*'), ('cache-control', 'private'),
                     ('content-disposition', 'inline; filename="%s"' % urllib.parse.quote(os.path.basename(p))),
                     ('content-security-policy', "default-src 'none'; media-src 'self'; style-src 'unsafe-inline'; img-src 'self'"),
                     ('content-type', mimetypes.guess_type(p)[0] or 'application/octet-stream'), ('x-content-type-options', 'nosniff'), ('content-length', str(len(data)))):
            self.send_header(k, v)
        if code == 206: self.send_header('content-range', 'bytes %d-%d/%d' % (start, end, size))
        self.end_headers()
        try: self.wfile.write(data)
        except Exception: pass
    def log_message(self, fmt, *args): sys.stderr.write('store %s %s %s\n' % (self.command, self.path[:60], self.headers.get('range') or ''))

if __name__ == '__main__':
    if not os.path.isdir(FILES): sys.exit('Give it a folder of test files: python3 tools/library-preview.py <folder>')
    threading.Thread(target=lambda: ThreadingHTTPServer(('127.0.0.1', 8766), Store).serve_forever(), daemon=True).start()
    print('Our Library with the files in %s: http://localhost:8765/documents.html (the stand-in store is %s)' % (FILES, STORE), flush=True)
    ThreadingHTTPServer(('127.0.0.1', 8765), Hub).serve_forever()
