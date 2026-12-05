// Streams a private Blob file to the browser as a download. The Library's
// files are private (not reachable by their raw URL), so the page links here
// instead. Gated by the hub password. Uses the RW token server-side via get().
//
// A link to a file can outlive the file: a post on the Message Board keeps pointing at a
// document after someone removes it from the Library. So a file that is not there gets a
// short page a person can read, not a line of JSON.
import { get } from '@vercel/blob';
import { Readable } from 'node:stream';

export const config = { maxDuration: 60 };

function gone(res) {
  res.statusCode = 404;
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Beam</title>'
    + '<body style="font-family:Jost,system-ui,sans-serif;background:#F3F5F7;color:#141B22;margin:0;padding:48px 20px;">'
    + '<div style="max-width:460px;margin:0 auto;"><h1 style="font-weight:300;font-size:30px;margin:0 0 10px;">That file is no longer in Our Library</h1>'
    + '<p style="color:#5A6775;font-size:15px;line-height:1.55;margin:0 0 18px;">Someone removed it after this link was made. If you need it, ask whoever posted it to add it again.</p>'
    + '<p style="font-size:14px;margin:0;"><a href="/documents.html" style="color:#1F5EFF;">Open Our Library</a></p></div></body>');
}

export default async function handler(req, res) {
  if (String((req.query && req.query.pw) || '').toLowerCase() !== 'scooter') { res.status(401).json({ error: 'unauthorized' }); return; }
  const pathname = (req.query && req.query.path) || '';
  if (!pathname) { res.status(400).json({ error: 'no path' }); return; }
  try {
    const r = await get(String(pathname), { access: 'private' });
    if (!r || r.statusCode !== 200 || !r.stream) { gone(res); return; }
    const raw = (req.query && req.query.name) ? String(req.query.name) : String(pathname).split('/').pop();
    const fname = raw.replace(/[\r\n"\\]/g, '').slice(0, 200) || 'file';
    res.setHeader('content-type', (r.blob && r.blob.contentType) || 'application/octet-stream');
    res.setHeader('content-disposition', 'attachment; filename="' + fname + '"');
    if (r.blob && r.blob.size) res.setHeader('content-length', String(r.blob.size));
    Readable.fromWeb(r.stream).pipe(res);
  } catch (e) {
    res.status(500).json({ error: String((e && e.message) || e) });
  }
}
