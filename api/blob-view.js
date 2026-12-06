// Shows a Library file in the browser without downloading it: a PDF, a picture, a video or
// a recording. Gated by the hub password, like the other blob endpoints.
//
// It does not send the file itself. It answers with a redirect to a signed address in the
// store that works for a few hours and then stops (Vercel Signed URLs). The browser reads
// the file straight from the store, so a long video plays and skips about without passing
// through this function, and the file is shown from the store's own web address, not the
// hub's, where nothing in it can reach the hub's pages.
//
// Only the kinds the browser shows by itself come through here, and only when the store
// holds the file as what its name says (shownByBrowser in _lib/logic.js). Word and text
// files are read by the Library page through blob-get.js and drawn by the page.
import { head, issueSignedToken, presignUrl, BlobNotFoundError } from '@vercel/blob';
import { fileRef, viewKind, shownByBrowser, filePage, FILE_GONE } from './_lib/logic.js';

export const config = { maxDuration: 30 };

const LINK_MS = 6 * 3600000;      // an address works for at least this long
const KNOWN_MS = 5 * 60000;       // how long what the store said about a file is trusted

// Signing needs a token from the store. One token signs any number of addresses, so it is
// kept while this function stays warm and replaced when it has less than LINK_MS left.
let signing = null;
async function signer(now) {
  if (!signing || signing.validUntil - now < LINK_MS) {
    signing = await issueSignedToken({ pathname: '*', operations: ['get'], validUntil: now + 2 * LINK_MS });
  }
  return signing;
}

// What kind of content the store holds for a path. A video asks for its file in many
// pieces, each one a request here, so the answer is remembered for a few minutes.
const known = new Map();
async function storedType(path, now) {
  const k = known.get(path);
  if (k && now - k.at < KNOWN_MS) return k.type;
  const type = (await head(path)).contentType || '';
  if (known.size > 200) known.clear();
  known.set(path, { type: type, at: now });
  return type;
}

function page(res, status, html) {
  res.statusCode = status;
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(html);
}

export default async function handler(req, res) {
  if (String((req.query && req.query.pw) || '').toLowerCase() !== 'scooter') { res.status(401).json({ error: 'unauthorized' }); return; }
  const ref = fileRef(String((req.query && req.query.path) || ''));
  if (!ref) { res.status(400).json({ error: 'no path' }); return; }
  const download = '/api/blob-get?pw=scooter&path=' + encodeURIComponent(ref.path) + '&name=' + encodeURIComponent(ref.name);
  const cannot = filePage('This file cannot be shown in the browser', 'It is not a kind of file a browser can open by itself. Download it to open it on your computer.', { href: download, text: 'Download ' + ref.name });
  try {
    const now = Date.now(), kind = viewKind(ref.path);
    let type = '';
    try { type = await storedType(ref.path, now); }
    catch (e) { if (e instanceof BlobNotFoundError) { page(res, 404, FILE_GONE); return; } throw e; }
    if (!shownByBrowser(kind, type)) { page(res, 415, cannot); return; }
    const signed = await presignUrl(await signer(now), { operation: 'get', pathname: ref.path, access: 'private' });
    res.statusCode = 302;
    res.setHeader('location', signed.presignedUrl);
    res.setHeader('cache-control', 'no-store');
    res.end();
  } catch (e) {
    res.status(500).json({ error: String((e && e.message) || e) });
  }
}
