// Lists the files in the Library (the private Blob store), newest first. Gated by the
// hub password. Uses BLOB_READ_WRITE_TOKEN from the environment.
//
// Each file says how the page can show it without downloading it (view: 'pdf', 'image',
// 'video', 'audio', 'text' or 'word'), or null for a file that only downloads. viewKind in
// _lib/logic.js is the one place that decides. Each also says which folder it is in
// (folder: '' for a file in none; fileFolder in _lib/logic.js works it out from the path).
//
// Listing is also how the hub notices an upload: the Library page lists right after it
// uploads, and any file newer than the last one Mike was told about triggers an alert
// email to him (see _lib/alerts.js). The page says who it is in an "x-hub-by" header after
// its own upload, so Mike is not emailed about files he uploaded himself.
//
// A document that was posted in a thread on the Message Board is left out of that alert:
// the email about the post already names it, so it is announced once and not twice.
// The same goes for a document posted on the sandbox board: it is test data, and nothing
// done in the sandbox causes an email.
import { list } from '@vercel/blob';
import { activityItems, notPosted, viewKind, fileFolder } from './_lib/logic.js';
import { kvGet } from './_lib/store.js';
import { alertActivity } from './_lib/alerts.js';

// The two boards as stored (the real one and the sandbox). One that cannot be read just now
// is null, and leaves nothing out of the alert.
function stored(keys) {
  return Promise.all(keys.map(async function (key) {
    try { return (await kvGet(key)).value; } catch (e) { return null; }
  }));
}
function boards() { return stored(['beam-progress', 'beam-progress-sandbox']); }
// The two meeting logs, the same way: a document kept with a meeting is announced by the
// email about the meeting.
function logs() { return stored(['beam-meetings', 'beam-meetings-sandbox']); }

export const config = { maxDuration: 30 };

export default async function handler(req, res) {
  if (String((req.query && req.query.pw) || '').toLowerCase() !== 'scooter') { res.status(401).json({ error: 'unauthorized' }); return; }
  try {
    const got = await Promise.all([list(), boards(), logs()]);
    const blobs = got[0].blobs;
    const files = blobs
      .map(function (b) { return { url: b.url, downloadUrl: b.downloadUrl, pathname: b.pathname, size: b.size, uploadedAt: b.uploadedAt, view: viewKind(b.pathname), folder: fileFolder(b.pathname) }; })
      .sort(function (a, b) { return new Date(b.uploadedAt) - new Date(a.uploadedAt); });
    const by = String((req.headers && req.headers['x-hub-by']) || '').slice(0, 40);
    await alertActivity('files', activityItems.files(notPosted(blobs, got[1], got[2]), by));     // never throws; cannot break the listing
    res.status(200).json({ files: files });
  } catch (error) {
    res.status(500).json({ error: (error && error.message) || 'list error' });
  }
}
