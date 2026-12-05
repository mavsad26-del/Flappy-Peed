/* AUREX LABS — HYPER ORBIT V4 loader. Vanilla JS, no dependencies.
   Progress = real bytes/tasks. Public API: window.AurexLoader.addTask(name, weight, fn(report)).
   Events: 'aurex:assets' (detail: {peed,mark,scream}) and 'aurex:done' (menu may appear). */
(() => {
'use strict';
const $ = id => document.getElementById(id), L = $('loader');
if (!L) return;
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches, coarse = matchMedia('(pointer:coarse)').matches;
let pref = null; try { pref = JSON.parse(localStorage.getItem('peed-v2') || '{}').gfx; } catch (e) {}
const hc = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 4;
const Q = { low: 0, medium: 1, high: 2, ultra: 3 }[pref] ?? (hc <= 3 || mem <= 2 ? 0 : coarse ? 1 : 2);
L.dataset.q = ['low', 'medium', 'high', 'ultra'][Q];
const CFG = [{ n: 40, pass: 2, pt: 0, tr: 10, dpr: 1 }, { n: 60, pass: 3, pt: 20, tr: 16, dpr: 1.5 }, { n: 84, pass: 3, pt: 46, tr: 24, dpr: 2 }, { n: 100, pass: 3, pt: 72, tr: 30, dpr: 2 }][Q];

/* ---------- real asset loading ---------- */
const ASSETS = [{ k: 'peed', u: 'assets/peed.png', w: 28000 }, { k: 'peedS', u: 'assets/peed-scream.png', w: 27000 }, { k: 'mark', u: 'assets/aurex-wordmark.png', w: 27000 }, { k: 'scream', u: 'assets/scream.mp3', w: 17300 }];
const tasks = [], data = {}; let sent = false;
const tick = () => new Promise(r => setTimeout(r));
function addTask(name, w, fn) {
  const t = { name, w, p: 0, done: false }; tasks.push(t);
  Promise.resolve().then(() => fn(p => { t.p = Math.max(t.p, Math.min(1, p)); })).catch(e => console.warn('[loader]', name, e)).then(() => { t.p = 1; t.done = true; });
  return t;
}
const progress = () => { let a = 0, b = 0; for (const t of tasks) { a += t.w * t.p; b += t.w; } return b ? a / b : 0; };
const allDone = () => tasks.every(t => t.done);
const missing = [], probe = u => new Promise(r => { const i = new Image(); i.onload = () => r(true); i.onerror = () => r(false); i.src = u; });
const decodeImg = u => new Promise(r => { const i = new Image(); i.onload = i.onerror = () => r(); i.src = u; if (i.decode) i.decode().then(r, r); });
ASSETS.forEach(a => addTask(a.k, a.w, async rep => {
  try {
    let buf, url = a.u;
    if (a.u.startsWith('data:')) { // embedded build: decode base64 in chunks (no network request)
      const b = atob(a.u.slice(a.u.indexOf(',') + 1)), n = b.length, out = new Uint8Array(n);
      for (let i = 0; i < n; i++) { out[i] = b.charCodeAt(i); if (i % 8192 === 0) { rep(i / n * .95); await tick(); } }
      buf = out.buffer;
    } else {
      let res = null; for (const c of [a.u, a.u.replace(/^assets\//, '')]) { try { const r = await fetch(c); if (r.ok) { res = r; break; } } catch (e) {} } if (!res) throw new Error('missing ' + a.u);
      const total = +res.headers.get('content-length') || a.w, rd = res.body && res.body.getReader && res.body.getReader();
      if (rd) { const parts = []; let got = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; rep(Math.min(.95, got / total)); } const u8 = new Uint8Array(got); let o = 0; for (const p of parts) { u8.set(p, o); o += p.length; } buf = u8.buffer; }
      else buf = await res.arrayBuffer();
      url = URL.createObjectURL(new Blob([buf], { type: a.k === 'scream' ? 'audio/mpeg' : 'image/png' }));
    }
    if (a.k !== 'scream') await decodeImg(url);
    data[a.k] = { buf, url };
  } catch (e) { // fetch blocked (e.g. file://) or file missing: try plain URLs in both layouts
    let ok = a.k === 'scream', u = a.u;
    if (!ok) for (const c of [a.u, a.u.replace(/^assets\//, '')]) if (await probe(c)) { ok = true; u = c; break; }
    if (!ok) missing.push(a.u.split('/').pop());
    data[a.k] = { url: u };
  }
}));
['600 16px "Chakra Petch"', '16px "Press Start 2P"'].forEach((f, i) => addTask('font' + i, 12000, () => Promise.race([document.fonts ? document.fonts.load(f) : 0, new Promise(r => setTimeout(r, 3500))])));
window.AurexLoader = { addTask, data, get progress() { return progress(); } };

/* ---------- UI: glass disc + orbit arcs (CSS-driven), JS only updates numbers ---------- */
const stage = $('loStage'), pctEl = $('loPct'), bar = $('loBar'), st = $('loSt');
function size() { const r = L.getBoundingClientRect(); L.style.setProperty('--u', Math.min(r.width * .74, r.height * .38) + 'px'); }
size(); addEventListener('resize', size);
let tmx = 0, tmy = 0, mx = 0, my = 0, lastPtr = -9e9;
if (!RM) L.addEventListener('pointermove', e => { const r = L.getBoundingClientRect(); tmx = ((e.clientX - r.left) / r.width - .5) * 2; tmy = ((e.clientY - r.top) / r.height - .5) * 2; lastPtr = performance.now(); }, { passive: true });
const MINT = RM ? 500 : 1800, T = RM ? { burst: 700, welcome: 1200, bye: 2800, hide: 3600, end: 4800 } : { burst: 1100, welcome: 1700, bye: 4300, hide: 5500, end: 6900 };
let phase = 'load', t0 = performance.now(), last = t0, shown = 0, shownInt = -1, tr = 0, dead = false, marked = false, marks = {};
function frame(now) {
  if (dead) return; requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000); last = now; const t = (now - t0) / 1000;
  const real = progress(), done = allDone();
  shown += (real - shown) * (1 - Math.exp(-dt * 6)); if (done && shown > .996) shown = 1;
  bar.style.transform = 'scaleX(' + shown.toFixed(3) + ')';
  const pi = Math.round(shown * 100); if (pi !== shownInt) { shownInt = pi; pctEl.textContent = pi; }
  if (data.mark && !marked) { marked = true; const w = $('loWord'); w.src = data.mark.url; w.style.opacity = 1; }
  if (done && !sent) { sent = true; dispatchEvent(new CustomEvent('aurex:assets', { detail: data })); }
  if (phase === 'load' && done && shown >= 1 && now - t0 >= MINT) { phase = 'charge'; tr = now; st.textContent = missing.length ? 'MISSING FILES: ' + missing.join(', ') : 'READY'; L.classList.add('ready'); }
  const ts = now - tr;
  if (phase === 'charge' && ts >= T.burst) { phase = 'burst'; L.classList.add('burst'); }
  if (phase === 'burst') {
    if (!marks.w && ts >= T.welcome) { marks.w = 1; L.classList.add('welcome'); }
    if (!marks.b && ts >= T.bye) { marks.b = 1; L.classList.add('bye'); }
    if (!marks.h && ts >= T.hide) { marks.h = 1; L.classList.add('hide'); dispatchEvent(new CustomEvent('aurex:done')); }
    if (ts >= T.end) { dead = true; removeEventListener('resize', size); L.remove(); return; }
  }
  if (!RM) { if (now - lastPtr > 2500) { tmx = Math.sin(t * .45) * .4; tmy = Math.cos(t * .36) * .3; } mx += (tmx - mx) * (1 - Math.exp(-dt * 4)); my += (tmy - my) * (1 - Math.exp(-dt * 4)); stage.style.transform = 'translate3d(' + (mx * 7).toFixed(1) + 'px,' + (my * 7 + Math.sin(t * .9) * 3).toFixed(1) + 'px,0)'; }
}
requestAnimationFrame(frame);
})();
