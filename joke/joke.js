/* A joke (Mike, 2026-12-23): the ring logo, all over the hub.
 *
 * hub.js loads this on every page. It only draws on top: no page, no saved data and none of
 * the real brand is changed. "Make it stop" turns it off on that device, and the same
 * button then says "Bring it back".
 *
 * To take it off for everyone, delete this folder and the line in hub.js that loads it.
 */
(function () {
  'use strict';

  var OFF_KEY = 'bb-joke-off';
  function isOff() { try { return localStorage.getItem(OFF_KEY) === '1'; } catch (e) { return false; } }
  function remember(off) { try { if (off) localStorage.setItem(OFF_KEY, '1'); else localStorage.removeItem(OFF_KEY); } catch (e) { /* private mode: until the next page */ } }

  var RINGS = 'url(joke/rings.svg)', SMALL = 'joke/rings-small.svg';
  // body gets its own layer so that what sits at z-index -1 is above the paper and behind the page.
  var CSS = ''
    + 'body{isolation:isolate;}'
    + 'body::before{content:"";position:fixed;inset:0;z-index:-1;pointer-events:none;background:url(joke/wallpaper.svg) 0 0/180px;opacity:.09;}'
    + '.bar .brand{position:relative;padding-right:40px;}'
    + '.bar .brand::after{content:"";position:absolute;right:0;top:50%;width:32px;height:32px;margin-top:-16px;background:' + RINGS + ' center/contain no-repeat;}'
    + '.nav .divi{width:13px;height:13px;margin:0 -6px;background:url(' + SMALL + ') center/contain no-repeat;}'
    + 'h1::after,h2::after{content:"";display:inline-block;width:.8em;height:.8em;margin-left:.3em;vertical-align:-.08em;background:' + RINGS + ' center/contain no-repeat;}'
    + 'a,button{cursor:url(' + SMALL + ') 16 16,pointer;}'
    + '.jk-big{position:fixed;z-index:-1;pointer-events:none;background:' + RINGS + ' center/contain no-repeat;}'
    + '.jk-a{width:420px;height:420px;left:-190px;top:22vh;}'
    + '.jk-b{width:300px;height:300px;right:-110px;top:9vh;}'
    + '.jk-c{width:480px;height:480px;right:-230px;bottom:4vh;}'
    + '@media (max-width:1180px){.jk-big{opacity:.13;}}'
    + '.jk-pop{position:fixed;z-index:60;pointer-events:none;width:90px;height:90px;margin:-45px 0 0 -45px;background:' + RINGS + ' center/contain no-repeat;animation:jk-pop .7s ease-out forwards;}'
    + '@keyframes jk-pop{0%{transform:scale(.2);opacity:1;}45%{transform:scale(1);opacity:1;}100%{transform:scale(.1);opacity:0;}}'
    + '@media (prefers-reduced-motion:reduce){.jk-pop{display:none;}}'
    + '@media print{body::before,.jk-big{display:none;}}';

  var BTN_CSS = ''
    + '.jk-btn{cursor:pointer;position:fixed;left:max(16px,env(safe-area-inset-left,0px));bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:30;font-family:var(--font,sans-serif);font-size:13px;font-weight:500;line-height:1;color:var(--ink,#17191C);background:var(--surface,#fff);border:1px solid var(--line,#E4DFD4);border-radius:6px;padding:11px 14px;box-shadow:0 2px 10px rgba(23,25,28,.14);}'
    + '@media print{.jk-btn{display:none;}}';

  var added = [];
  function add(tag, cls) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    added.push(el);
    return el;
  }

  function pop(e) {
    if (!e.clientX && !e.clientY) return;            // a click made from the keyboard has no place
    var p = document.createElement('div');
    p.className = 'jk-pop';
    p.style.left = e.clientX + 'px'; p.style.top = e.clientY + 'px';
    document.body.appendChild(p);
    setTimeout(function () { p.remove(); }, 750);
  }

  var icon = document.querySelector('link[rel="icon"]'), realIcon = icon && icon.getAttribute('href');
  function turnOn() {
    var style = add('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    if (icon) icon.setAttribute('href', SMALL);
    ['jk-a', 'jk-b', 'jk-c'].forEach(function (c) {
      var big = add('div', 'jk-big ' + c);
      big.setAttribute('aria-hidden', 'true');
      document.body.appendChild(big);
    });
    document.addEventListener('click', pop);
  }
  function turnOff() {
    document.removeEventListener('click', pop);
    if (icon) icon.setAttribute('href', realIcon);
    added.forEach(function (el) { el.remove(); });
    added = [];
  }

  // The one button: it stays on the page either way, so a slip can be undone.
  var btnStyle = document.createElement('style');
  btnStyle.textContent = BTN_CSS;
  document.head.appendChild(btnStyle);
  var on = !isOff(), btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'jk-btn';
  function show() { btn.textContent = on ? 'Make it stop' : 'Bring it back'; }
  btn.addEventListener('click', function (e) {
    e.stopPropagation();
    on = !on;
    remember(!on);
    if (on) turnOn(); else turnOff();
    show();
  });
  show();
  if (on) turnOn();
  document.body.appendChild(btn);
})();
