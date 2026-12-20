/* Beam hub: the one script every page loads.
 *
 *   1. "Suggest a change"  the dark strip at the foot of every page, closed until its
 *                          button is clicked. Sends to /api/feedback, which adds it to
 *                          the queue shown on Our RoadMap.
 *   2. "What's new"        a button in the bottom corner of every page. It opens the list
 *                          of what has been added to the hub, read from whatsnew.json, and
 *                          shows a count when there is something this device has not seen.
 *   3. "Making Things Real" a button at the top right of every page. It opens the list of
 *                          what the three of us still have to define, read from real.json,
 *                          each with the suggestions made for it. window.BeamReal is how
 *                          real.html reads the same list.
 *   4. window.BeamLibrary  the one way a page adds a file to Our Library or links to one.
 *                          Our Library uses it for its own uploads, and the Message Board
 *                          for a document posted in a thread.
 *
 * Change it here and every page gets the change. Nothing in here is page-specific.
 */
(function () {
  'use strict';

  var NAME_KEY = 'bb-progress-name';    // the name Our RoadMap and the Message Board already remember
  var SEEN_KEY = 'bb-whatsnew-seen';    // time (ms) of the newest What's-new entry this device has shown
  var FRESH_MS = 14 * 86400000;         // on a device's first visit, the last two weeks count as new
  var MAX_TEXT = 2000;                  // keep in step with MAX_TEXT in api/_lib/logic.js
  var SHOWN = 5;                        // What's-new entries shown before "show earlier"

  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode: fine */ } }
  function ms(x) { var n = Date.parse(x); return isNaN(n) ? 0 : n; }
  function esc(x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function pageId() {
    var p = (location.pathname.split('/').pop() || 'index.html').replace(/\.html$/, '');
    return /^[a-z0-9-]{1,40}$/.test(p) ? p : 'index';
  }
  function day(t) { try { return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); } catch (e) { return ''; } }

  // Suggest a change is drawn so it cannot be taken for a place to talk. Every other box in
  // the hub that you type in is a white card on the page (a post, a reply, a comment on a
  // file). This one is a dark strip across the foot of the page, in the colour of the
  // suggestions queue on Our RoadMap (ochre), and it is closed until its button is clicked.
  // Two notes meant for the Message Board were sent from it while it looked like a post box.
  // TONE is ochre made light enough to read on the dark strip.
  var TONE = '#E3AC52';
  // The first rule is for a page shorter than the window: whatever is left below the strip
  // is the strip's own colour, so it never sits in the middle of the page with paper under it.
  var CSS = ''
    + 'html{background:var(--ink,#17191C);}'
    + '.fbk-wrap{background:var(--ink,#17191C);border-top:3px solid var(--ochre,#94671C);color:rgba(255,255,255,.66);font-family:var(--font,sans-serif);color-scheme:dark;}'
    + '.fbk{max-width:760px;margin:0 auto;padding:22px max(18px,env(safe-area-inset-right,0px)) calc(26px + env(safe-area-inset-bottom,0px)) max(18px,env(safe-area-inset-left,0px));}'
    + '.fbk-head{display:flex;align-items:center;gap:14px 26px;flex-wrap:wrap;}'
    + '.fbk-say{flex:1 1 320px;min-width:0;}'
    + '.fbk-lab{font-size:10px;font-weight:500;letter-spacing:.22em;text-transform:uppercase;color:' + TONE + ';margin:0 0 5px;}'
    + '.fbk-q{font-size:15.5px;line-height:1.4;color:#fff;margin:0;}'
    + '.fbk-hint{font-size:12.5px;line-height:1.55;margin:5px 0 0;}'
    + '.fbk-hint b{font-weight:500;color:#fff;}'
    + '.fbk a{color:' + TONE + ';text-decoration:underline;text-underline-offset:2px;white-space:nowrap;}'
    + '.fbk-open{font:inherit;font-weight:500;letter-spacing:.12em;text-transform:uppercase;font-size:12px;white-space:nowrap;color:' + TONE + ';background:transparent;border:1px solid ' + TONE + ';border-radius:999px;padding:10px 22px;cursor:pointer;}'
    + '.fbk-open:hover{background:' + TONE + ';color:var(--ink,#17191C);}'
    + '.fbk-open:focus-visible,.fbk-go:focus-visible{outline:2px solid #fff;outline-offset:2px;}'
    + '.fbk-form{margin-top:18px;padding-top:18px;border-top:1px solid rgba(255,255,255,.14);}'
    + '.fbk-form[hidden]{display:none;}'
    + '.fbk-row{display:flex;gap:10px;align-items:center;margin-bottom:11px;}'
    + '.fbk-name,.fbk-text{font:inherit;color:#fff;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.22);border-radius:6px;}'
    + '.fbk-name{font-size:13px;padding:8px 11px;width:150px;}'
    + '.fbk-text{display:block;font-size:14px;line-height:1.5;padding:10px 12px;min-height:84px;resize:vertical;width:100%;}'
    + '.fbk-name::placeholder,.fbk-text::placeholder{color:rgba(255,255,255,.5);}'
    + '.fbk-name:focus,.fbk-text:focus{outline:2px solid ' + TONE + ';outline-offset:1px;border-color:transparent;}'
    + '.fbk-as{font-size:12px;color:rgba(255,255,255,.5);}'
    + '.fbk-foot{display:flex;align-items:center;gap:14px;margin-top:12px;}'
    + '.fbk-go{font:inherit;font-weight:500;letter-spacing:.12em;text-transform:uppercase;font-size:12px;background:' + TONE + ';color:var(--ink,#17191C);border:0;border-radius:999px;padding:11px 26px;cursor:pointer;}'
    + '.fbk-go[disabled]{opacity:.55;cursor:default;}'
    + '.fbk-count{font-size:11px;color:rgba(255,255,255,.5);}'
    + '.fbk-count.near{color:#FF9C8F;}'
    + '.fbk-stat{font-size:12.5px;line-height:1.5;color:#6FE0C2;margin:10px 0 0;min-height:18px;}'
    + '.fbk-stat.err{color:#FF9C8F;}'
    // What's new: a button fixed in the bottom corner, and the panel it opens above itself.
    // The strip's own foot is deepened (the first rule) so that at the end of a page the
    // button never sits on top of the Suggest a change button.
    + '.fbk{padding-bottom:calc(84px + env(safe-area-inset-bottom,0px));}'
    + '.wn-btn{position:fixed;right:max(16px,env(safe-area-inset-right,0px));bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:30;display:inline-flex;align-items:center;gap:8px;font-family:var(--font,sans-serif);font-size:13px;font-weight:500;line-height:1;color:var(--ink,#17191C);background:var(--surface,#fff);border:1px solid var(--line,#E4DFD4);border-radius:6px;padding:11px 14px;cursor:pointer;box-shadow:0 2px 10px rgba(23,25,28,.14);}'
    + '.wn-btn:hover{border-color:var(--ink,#17191C);}'
    + '.wn-btn:focus-visible,.wn-x:focus-visible,.wn-more:focus-visible{outline:2px solid var(--accent,#6B1F2A);outline-offset:2px;}'
    + '.wn-n{font-size:11px;font-weight:600;color:#fff;background:var(--accent,#6B1F2A);border-radius:999px;padding:3px 7px;}'
    + '.wn-n[hidden],.wn-panel[hidden]{display:none;}'
    + '.wn-panel{position:fixed;right:max(16px,env(safe-area-inset-right,0px));bottom:calc(66px + env(safe-area-inset-bottom,0px));z-index:30;width:min(420px,calc(100vw - 32px));max-height:min(70vh,calc(100vh - 96px));display:flex;flex-direction:column;font-family:var(--font,sans-serif);color:var(--ink,#17191C);background:var(--surface,#fff);border:1px solid var(--line,#E4DFD4);border-radius:8px;box-shadow:0 12px 40px rgba(23,25,28,.22);}'
    + '.wn-top{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:14px 18px 12px;border-bottom:1px solid var(--hair,#ECE8DF);}'
    + '.wn-ttl{font-family:var(--serif,Georgia,serif);font-size:21px;font-weight:500;line-height:1.1;margin:0;}'
    + '.wn-x{font:inherit;font-size:20px;line-height:1;color:var(--muted,#55585D);background:none;border:0;padding:2px 6px;cursor:pointer;}'
    + '.wn-list{overflow-y:auto;overscroll-behavior:contain;padding:2px 18px 8px;}'
    + '.wn-item{padding:14px 0;border-bottom:1px solid var(--hair,#ECE8DF);}'
    + '.wn-item:last-child{border-bottom:0;}'
    + '.wn-h{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;}'
    + '.wn-t{font-size:15px;font-weight:500;}'
    + '.wn-dot{font-size:9px;color:var(--accent,#6B1F2A);vertical-align:middle;}'
    + '.wn-when{font-size:11px;color:var(--faint,#6E7175);letter-spacing:.04em;margin-left:auto;white-space:nowrap;}'
    + '.wn-d{font-size:13.5px;line-height:1.55;color:var(--muted,#55585D);margin-top:5px;}'
    + '.wn-by{font-size:11px;letter-spacing:.04em;color:var(--faint,#6E7175);margin-top:6px;}'
    + '.wn-more{font:inherit;font-size:11px;font-weight:500;letter-spacing:.14em;text-transform:uppercase;color:var(--accent,#6B1F2A);background:none;border:0;padding:12px 0 8px;cursor:pointer;}'
    + '.wn-empty{color:var(--faint,#6E7175);font-size:13px;padding:16px 0;}'
    // Making Things Real: a button at the top right of the bar, on the line the name is on
    // (the nav is as wide as the column, so it always sits on the line below). Its panel
    // hangs under the button.
    + '.mr-wrap{position:relative;margin-left:auto;}'
    + '.mr-btn{font-family:var(--font,sans-serif);font-size:12.5px;font-weight:500;line-height:1;white-space:nowrap;color:var(--ink,#17191C);background:var(--surface,#fff);border:1px solid var(--line,#E4DFD4);border-radius:4px;padding:8px 11px;cursor:pointer;}'
    + '.mr-btn:hover,.mr-btn[aria-expanded="true"]{border-color:var(--ink,#17191C);}'
    + '.mr-btn:focus-visible,.mr-go:focus-visible,.mr-all:focus-visible{outline:2px solid var(--accent,#6B1F2A);outline-offset:2px;}'
    + '.mr-panel[hidden]{display:none;}'
    + '.mr-panel{position:absolute;right:0;top:calc(100% + 8px);z-index:40;width:min(340px,calc(100vw - 32px));max-height:min(70vh,calc(100vh - 120px));display:flex;flex-direction:column;font-family:var(--font,sans-serif);font-size:14px;line-height:1.5;color:var(--ink,#17191C);background:var(--surface,#fff);border:1px solid var(--line,#E4DFD4);border-radius:8px;box-shadow:0 12px 40px rgba(23,25,28,.22);}'
    + '.mr-list{overflow-y:auto;overscroll-behavior:contain;padding:2px 18px 6px;}'
    + '.mr-item{padding:14px 0;border-bottom:1px solid var(--hair,#ECE8DF);}'
    + '.mr-n{font-size:15px;font-weight:500;}'
    + '.mr-s{display:flex;flex-wrap:wrap;gap:8px;margin-top:9px;}'
    + '.mr-go{display:inline-block;font-size:13px;font-weight:500;line-height:1;color:#fff;background:var(--ink,#17191C);border-radius:4px;padding:9px 12px;text-decoration:none;}'
    + '.mr-go:hover{background:#000;}'
    + '.mr-none{font-size:13px;color:var(--faint,#6E7175);margin-top:6px;}'
    + '.mr-all{display:inline-block;font-size:13px;color:var(--accent,#6B1F2A);text-decoration:none;padding:12px 0 10px;}'
    + '.mr-all:hover{text-decoration:underline;text-underline-offset:2px;}';

  // ------------------------------------------------------------ Suggest a change
  function suggestBox() {
    if (document.getElementById('fbk-go')) return;
    var here = pageId();
    // Where talking belongs instead, said for the page you are on.
    var talk = here === 'board' ? 'To talk to each other, post above.'
      : here === 'documents' ? 'To talk about a file, use <b>Comment</b> under it.'
      : 'To talk to each other, use the <a href="board.html">Message Board</a>.';
    var sec = document.createElement('section');
    sec.className = 'fbk-wrap';
    sec.setAttribute('aria-label', 'Suggest a change to the hub');
    sec.innerHTML = '<div class="fbk">'
      + '<div class="fbk-head"><div class="fbk-say">'
      + '<p class="fbk-lab">The hub itself</p>'
      + '<p class="fbk-q">Want something on this site changed or added?</p>'
      + '<p class="fbk-hint">This goes to Mike as a request to change the hub. ' + talk + '</p>'
      + '</div><button class="fbk-open" id="fbk-open" type="button" aria-expanded="false" aria-controls="fbk-form">Suggest a change</button></div>'
      + '<div class="fbk-form" id="fbk-form" hidden>'
      + '<div class="fbk-row"><input class="fbk-name" id="fbk-name" maxlength="40" placeholder="your name" autocomplete="given-name" aria-label="Your name" /><span class="fbk-as">sending as</span></div>'
      + '<textarea class="fbk-text" id="fbk-text" maxlength="' + MAX_TEXT + '" placeholder="e.g. On the Vision page, change the tagline to&hellip;" aria-label="What should change in the hub"></textarea>'
      + '<div class="fbk-foot"><button class="fbk-go" id="fbk-go" type="button">Send</button><span class="fbk-count" id="fbk-count"></span></div>'
      + '<p class="fbk-stat" id="fbk-stat" role="status" aria-live="polite"></p>'
      + '</div></div>';
    document.body.appendChild(sec);

    var nameEl = document.getElementById('fbk-name'), textEl = document.getElementById('fbk-text');
    var btn = document.getElementById('fbk-go'), stat = document.getElementById('fbk-stat'), countEl = document.getElementById('fbk-count');
    var openBtn = document.getElementById('fbk-open'), form = document.getElementById('fbk-form');
    nameEl.value = get(NAME_KEY) || '';
    nameEl.addEventListener('change', function () { var v = nameEl.value.trim(); if (v) set(NAME_KEY, v); });

    // Closed until asked for. Closing only hides it: what was typed is still there when it
    // is opened again.
    openBtn.addEventListener('click', function () {
      var open = form.hidden;
      form.hidden = !open;
      openBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      openBtn.textContent = open ? 'Close' : 'Suggest a change';
      if (!open) return;
      if (!nameEl.value.trim()) nameEl.value = get(NAME_KEY) || '';      // typed on this page since it loaded
      (nameEl.value.trim() ? textEl : nameEl).focus({ preventScroll: true });
      try { sec.scrollIntoView({ block: 'end', behavior: 'smooth' }); } catch (e) { sec.scrollIntoView(false); }
    });

    function say(html, isErr) { stat.className = 'fbk-stat' + (isErr ? ' err' : ''); stat.innerHTML = html; }
    function count() {
      var n = textEl.value.length;
      countEl.textContent = n > MAX_TEXT * 0.75 ? n + ' / ' + MAX_TEXT : '';
      countEl.className = 'fbk-count' + (n >= MAX_TEXT ? ' near' : '');
    }
    textEl.addEventListener('input', count);

    function send() {
      if (btn.disabled) return;
      var by = nameEl.value.trim(), text = textEl.value.trim();
      if (!by) { say('Add your name first, so Mike knows who to ask.', true); nameEl.focus(); return; }
      if (!text) { say('Write the change you want first.', true); textEl.focus(); return; }
      set(NAME_KEY, by);
      btn.disabled = true;
      say('Sending&hellip;');
      fetch('/api/feedback', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ by: by, text: text, page: here }) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, status: r.status, j: j || {} }; }); })
        .then(function (res) {
          btn.disabled = false;
          if (!res.ok) { say(esc(res.j.error || ('Could not send (error ' + res.status + ').')) + ' Your text is still here.', true); return; }
          textEl.value = ''; count();
          say('Sent. Mike gets an email about it, and it is in the queue ' + (here === 'progress' ? 'above' : 'on <a href="progress.html">Our RoadMap</a>') + ', where all three of us can see it. It clears itself once it is built or we decide to pass.');
          try { window.dispatchEvent(new CustomEvent('hub:suggestion', { detail: res.j.entry || null })); } catch (e) { /* old browser: the queue refreshes on its own */ }
        })
        .catch(function () { btn.disabled = false; say('Could not send. Your text is still here; check your connection and try again.', true); });
    }
    btn.addEventListener('click', send);
    textEl.addEventListener('keydown', function (e) { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); send(); } });
  }

  // ------------------------------------------------------------ What's new
  // A button in the bottom corner of every page. Clicking it opens the list above it; Esc,
  // the cross, the button again or a click anywhere else closes it. The number on the
  // button is how many entries are newer than the last time this device opened the list,
  // and opening the list is what counts as having seen them. "#whatsnew" on any page's
  // address opens the list, so an email or a post can point straight at it.
  // Who an entry is down to: the founder who asked (suggestedBy) and the founder whose Claude
  // made the change (builtBy). creditLine() in api/_lib/logic.js says the same in the emails.
  function credit(asked, built) {
    asked = String(asked || '').trim(); built = String(built || '').trim();
    if (built && asked && built !== asked) return 'Suggested by ' + asked + ', changed by ' + built;
    if (built) return 'Changed by ' + built;
    return asked ? 'Suggested by ' + asked : '';
  }
  function whatsNew() {
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'wn-btn'; btn.id = 'wn-btn';
    btn.setAttribute('aria-haspopup', 'dialog'); btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-controls', 'wn-panel');
    btn.innerHTML = 'What’s new<span class="wn-n" id="wn-n" hidden></span>';
    var panel = document.createElement('div');
    panel.className = 'wn-panel'; panel.id = 'wn-panel'; panel.hidden = true;
    panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'What’s new in the hub');
    panel.innerHTML = '<div class="wn-top"><p class="wn-ttl">What’s new</p><button type="button" class="wn-x" id="wn-x" aria-label="Close">&times;</button></div>'
      + '<div class="wn-list" id="wn-list"><div class="wn-empty">Loading&hellip;</div></div>';
    document.body.appendChild(panel);
    document.body.appendChild(btn);
    var listEl = panel.querySelector('#wn-list');
    var nEl = btn.querySelector('#wn-n');
    var entries = null, failed = false, baseline = 0;

    function item(e) {
      var isNew = e.t > baseline;
      return '<div class="wn-item"><div class="wn-h"><span class="wn-t">' + (isNew ? '<span class="wn-dot" title="New since you last looked">●</span> ' : '') + esc(e.title) + '</span>'
        + '<span class="wn-when">' + esc(day(e.t)) + '</span></div>'
        + (e.what ? '<div class="wn-d">' + esc(e.what) + '</div>' : '')
        + (e.by ? '<div class="wn-by">' + esc(e.by) + '</div>' : '')
        + '</div>';
    }
    function draw() {
      if (failed) { listEl.innerHTML = '<div class="wn-empty">Could not load the updates just now. Reload the page to try again.</div>'; return; }
      if (!entries) return;                                  // still loading: it is drawn when the list arrives
      if (!entries.length) { listEl.innerHTML = '<div class="wn-empty">Nothing yet. When something is added to the hub, it shows up here with what it does.</div>'; return; }
      var html = entries.slice(0, SHOWN).map(item).join('');
      var rest = entries.slice(SHOWN);
      if (rest.length) {
        html += '<div id="wn-rest" hidden>' + rest.map(item).join('') + '</div>'
          + '<button class="wn-more" id="wn-more" type="button">Show ' + rest.length + ' earlier</button>';
      }
      listEl.innerHTML = html;
      var more = listEl.querySelector('#wn-more');
      if (more) more.addEventListener('click', function (ev) { ev.stopPropagation(); listEl.querySelector('#wn-rest').hidden = false; more.remove(); });
      // This device has now seen everything up to the newest. The dots stay for this look;
      // the number on the button goes.
      set(SEEN_KEY, String(entries[0].t));
      baseline = entries[0].t;
      nEl.hidden = true; btn.removeAttribute('title');
    }
    function open() { panel.hidden = false; btn.setAttribute('aria-expanded', 'true'); draw(); }
    function close() { if (panel.hidden) return; panel.hidden = true; btn.setAttribute('aria-expanded', 'false'); }
    btn.addEventListener('click', function () { if (panel.hidden) open(); else close(); });
    panel.querySelector('#wn-x').addEventListener('click', function () { close(); btn.focus(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panel.hidden) { close(); btn.focus(); } });
    document.addEventListener('click', function (e) { if (!panel.hidden && !panel.contains(e.target) && !btn.contains(e.target)) close(); });
    function hashed() { if (location.hash === '#whatsnew') open(); }
    window.addEventListener('hashchange', hashed);

    fetch('whatsnew.json', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) {
        entries = ((j && Array.isArray(j.entries)) ? j.entries : [])
          .filter(function (e) { return e && e.title && ms(e.at) > 0; })
          .map(function (e) { return { t: ms(e.at), title: e.title, what: e.what || '', by: credit(e.suggestedBy, e.builtBy) }; })
          .sort(function (a, b) { return b.t - a.t; });
        baseline = Number(get(SEEN_KEY)) || (Date.now() - FRESH_MS);
        var fresh = entries.filter(function (e) { return e.t > baseline; }).length;
        if (fresh) { nEl.textContent = String(fresh); nEl.hidden = false; btn.title = fresh === 1 ? '1 new thing in the hub' : fresh + ' new things in the hub'; }
        if (!panel.hidden) draw();
        hashed();
      })
      .catch(function () { failed = true; if (!panel.hidden) draw(); });
  }

  // ------------------------------------------------------------ Making Things Real
  // The list of what the three of us still have to define, kept in real.json:
  //   { items: [{ id, name, suggestions: [{ id, by, folder }] }] }
  // A suggestion is a folder of pictures in Our Library, and real.html#<suggestion id> walks
  // through them one at a time. The pictures are in the Library and not in this repo because
  // the repo is public and what they say (who owns what, who is paid what) is not.
  // window.BeamReal is how real.html reads the same list, so the button and the page can
  // never name or link a suggestion differently.
  var realList = null;
  window.BeamReal = {
    // Resolves with the items, each { id, name, suggestions: [{ id, by, folder }] }.
    load: function () {
      if (!realList) {
        realList = fetch('real.json', { cache: 'no-store' })
          .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
          .then(function (j) {
            return ((j && Array.isArray(j.items)) ? j.items : [])
              .filter(function (it) { return it && it.id && it.name; })
              .map(function (it) {
                return { id: String(it.id), name: String(it.name), suggestions: (Array.isArray(it.suggestions) ? it.suggestions : [])
                  .filter(function (s) { return s && s.id && s.by && s.folder; })
                  .map(function (s) { return { id: String(s.id), by: String(s.by), folder: String(s.folder) }; }) };
              });
          });
        realList.catch(function () { realList = null; });      // a failed read is tried again next time
      }
      return realList;
    },
    // What a suggestion's button reads, and where it goes.
    label: function (s) { return s.by + '’s suggestion'; },
    href: function (s) { return 'real.html#' + encodeURIComponent(s.id); },
    // One item as the list shows it, in the panel and on real.html.
    itemHtml: function (it) {
      var R = window.BeamReal;
      return '<div class="mr-item"><div class="mr-n">' + esc(it.name) + '</div>'
        + (it.suggestions.length
          ? '<div class="mr-s">' + it.suggestions.map(function (s) { return '<a class="mr-go" href="' + esc(R.href(s)) + '">' + esc(R.label(s)) + '</a>'; }).join('') + '</div>'
          : '<div class="mr-none">No suggestion yet.</div>')
        + '</div>';
    }
  };
  function makingReal() {
    var nav = document.querySelector('.bar .nav');
    if (!nav || document.getElementById('mr-btn')) return;
    var wrap = document.createElement('span');
    wrap.className = 'mr-wrap';
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'mr-btn'; btn.id = 'mr-btn'; btn.textContent = 'Making Things Real';
    btn.setAttribute('aria-haspopup', 'dialog'); btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-controls', 'mr-panel');
    var panel = document.createElement('div');
    panel.className = 'mr-panel'; panel.id = 'mr-panel'; panel.hidden = true;
    panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Making Things Real: what we still have to define');
    panel.innerHTML = '<div class="wn-top"><p class="wn-ttl">Making Things Real</p><button type="button" class="wn-x" id="mr-x" aria-label="Close">&times;</button></div>'
      + '<div class="mr-list" id="mr-list"><div class="wn-empty">Loading&hellip;</div></div>';
    wrap.appendChild(btn);
    wrap.appendChild(panel);
    nav.parentNode.insertBefore(wrap, nav);                    // after the name, before the nav
    var listEl = panel.querySelector('#mr-list');
    function draw() {
      window.BeamReal.load().then(function (items) {
        listEl.innerHTML = (items.length ? items.map(window.BeamReal.itemHtml).join('') : '<div class="wn-empty">Nothing on the list yet.</div>')
          + '<a class="mr-all" href="real.html">Open the whole list</a>';
      }).catch(function () { listEl.innerHTML = '<div class="wn-empty">Could not load the list just now. Reload the page to try again.</div>'; });
    }
    function open() { panel.hidden = false; btn.setAttribute('aria-expanded', 'true'); draw(); }
    function close() { if (panel.hidden) return; panel.hidden = true; btn.setAttribute('aria-expanded', 'false'); }
    btn.addEventListener('click', function () { if (panel.hidden) open(); else close(); });
    panel.querySelector('#mr-x').addEventListener('click', function () { close(); btn.focus(); });
    // A link in the panel leads to real.html; when that is the page already open, only its
    // address changes, so the panel has to close itself.
    listEl.addEventListener('click', function (e) { if (e.target && e.target.closest && e.target.closest('a')) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panel.hidden) { close(); btn.focus(); } });
    document.addEventListener('click', function (e) { if (!panel.hidden && !panel.contains(e.target) && !btn.contains(e.target)) close(); });
  }

  // ------------------------------------------------------------ Our Library, from any page
  // The Library's files are private: they are added and downloaded through /api/blob-*,
  // which ask for the hub password. LIB_PW is that password, the same convenience lock
  // Our Library has in its own source; it is not a secret. What keeps the Library private
  // on a shared link is the gate on its page, so a page that is not the Library asks
  // unlocked() before it offers to add a file or download one: a device that has never
  // opened the Library with the password is sent there first.
  //
  // A file is known everywhere by its path in the store (what upload() resolves with, and
  // what a post on the board keeps). name() is how that path is shown to a person; keep it
  // in step with baseName() in api/_lib/logic.js.
  //
  // A file can sit in a folder: its path is then "<folder>/<file>". folder() reads the
  // folder out of a path, and folderName() makes a name someone dropped or chose fit to be
  // one; keep them in step with fileFolder() and folderName() in api/_lib/logic.js, which
  // the upload endpoint checks every path against.
  var GATE_KEY = 'bb-docs-gate2', LIB_PW = 'scooter', MAX_FOLDER = 60;
  function libName(path) { return String(path || '').split('/').pop().replace(/-[a-zA-Z0-9]{20,}(?=\.[^.]+$)/, ''); }
  function libFolder(path) { var p = String(path || ''), i = p.indexOf('/'); return i > 0 ? p.slice(0, i) : ''; }
  function folderName(raw) {
    return String(raw == null ? '' : raw)
      .replace(/[^\p{L}\p{N} \-_.,'’&()+!]/gu, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^[. ]+/, '')
      .slice(0, MAX_FOLDER)
      .replace(/[. ]+$/, '');
  }
  window.BeamLibrary = {
    MAX_BYTES: 50 * 1048576,                // the most one file can be; api/blob-upload.js holds the real limit
    unlocked: function () { return get(GATE_KEY) === 'ok'; },
    name: libName,
    folder: libFolder,
    folderName: folderName,
    size: function (n) { if (n == null || isNaN(n)) return ''; if (n < 1024) return n + ' B'; if (n < 1048576) return (n / 1024).toFixed(0) + ' KB'; return (n / 1048576).toFixed(1) + ' MB'; },
    // The address that downloads a file.
    href: function (path, name) { return '/api/blob-get?pw=' + encodeURIComponent(LIB_PW) + '&path=' + encodeURIComponent(path) + '&name=' + encodeURIComponent(name || libName(path)); },
    // The address of a file's row in Our Library (the page asks for the password if it has to).
    page: function (path) { return 'documents.html#f=' + encodeURIComponent(path); },
    // The address that opens a file in Our Library's viewer (likewise).
    view: function (path) { return 'documents.html#view=' + encodeURIComponent(path); },
    // The address a page gives an <img> to draw a picture that is in the Library. It answers
    // with a redirect to a signed address in the store, as View in Our Library uses
    // (api/blob-view.js). Only on a device where unlocked() is true.
    show: function (path) { return '/api/blob-view?pw=' + encodeURIComponent(LIB_PW) + '&path=' + encodeURIComponent(path); },
    // The address of a folder in Our Library (likewise): the page opens that folder.
    folderPage: function (name) { return 'documents.html#folder=' + encodeURIComponent(name); },
    // What is in Our Library right now, newest first: [{ path, name, size, at, folder }]
    // (folder is '' for a file in none). Only on a device that has opened the Library.
    // Rejects with an Error whose message a person can read.
    list: function () {
      if (get(GATE_KEY) !== 'ok') return Promise.reject(new Error('open Our Library on this device once first'));
      return fetch('/api/blob-list?pw=' + encodeURIComponent(LIB_PW), { cache: 'no-store' }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok) throw new Error((j && j.error) || ('the Library answered ' + r.status));
          return ((j && j.files) || []).map(function (f) {
            return { path: f.pathname, name: libName(f.pathname), size: f.size, at: f.uploadedAt, folder: f.folder || libFolder(f.pathname) };
          });
        });
      });
    },
    // Adds one file. onProgress is called with a whole number from 0 to 100. folder, when
    // given, is the folder it goes in (made fit by folderName; a name with nothing usable in
    // it means no folder). Resolves with { path, name, size, url, folder }; rejects with an
    // Error whose message a person can read.
    upload: function (file, onProgress, folder) {
      var dir = folderName(folder);
      // A "/" in a file's own name would read as a folder, so it goes in as "-".
      var name = String(file.name || 'file').replace(/\//g, '-');
      return import('https://esm.sh/@vercel/blob@2.9.0/client').then(function (mod) {
        return mod.upload((dir ? dir + '/' : '') + name, file, {
          access: 'private',
          handleUploadUrl: '/api/blob-upload',
          multipart: true,
          clientPayload: JSON.stringify({ pw: LIB_PW }),
          onUploadProgress: function (p) { if (onProgress && p && p.percentage != null) onProgress(Math.round(p.percentage)); }
        });
      }).then(function (r) {
        if (!r || !r.pathname) throw new Error('the Library did not say where it put the file');
        return { path: r.pathname, name: libName(r.pathname), size: file.size, url: r.url, folder: libFolder(r.pathname) };
      });
    }
  };

  function start() {
    var s = document.createElement('style');
    s.textContent = CSS;
    document.head.appendChild(s);
    suggestBox();
    whatsNew();
    makingReal();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
