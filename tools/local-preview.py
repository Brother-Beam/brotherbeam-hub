#!/usr/bin/env python3
# Try a page before it is deployed.
#
#   python3 tools/local-preview.py 8765      then open http://localhost:8765/board.html?sandbox=1
#
# Serves the pages from this working copy, and passes every /api/ call through to the live
# site. So a changed page runs against the real endpoints without being deployed first.
# Use it with ?sandbox=1 pages: the calls are real, and a post made on a non-sandbox page
# here is a real post on the founders' board.
#
# The endpoints it reaches are the DEPLOYED ones. When a change touches both a page and its
# endpoint, deploy the endpoint first (it must keep working with the page that is live),
# try the new page here, then deploy the page.
import os, sys, urllib.request, urllib.error
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

HUB = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIVE = "https://brotherbeam-hub.vercel.app"

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=HUB, **k)
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()
    def _pass_through(self, method):
        n = int(self.headers.get("content-length") or 0)
        body = self.rfile.read(n) if n else None
        req = urllib.request.Request(LIVE + self.path, data=body, method=method)
        for name in ("content-type", "x-hub-by"):
            if self.headers.get(name): req.add_header(name, self.headers[name])
        try:
            r = urllib.request.urlopen(req, timeout=60); code = r.status
        except urllib.error.HTTPError as e:
            r = e; code = e.code
        data = r.read()
        self.send_response(code)
        self.send_header("content-type", r.headers.get("content-type") or "application/json")
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)
    def do_GET(self):
        if self.path.startswith("/api/"): return self._pass_through("GET")
        return super().do_GET()
    def do_POST(self):
        if self.path.startswith("/api/"): return self._pass_through("POST")
        self.send_error(405)
    def log_message(self, fmt, *args):
        sys.stderr.write("%s %s\n" % (self.command, self.path))

if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    print("Serving %s on http://localhost:%d (api calls go to %s)" % (HUB, port, LIVE))
    ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
