(() => {
'use strict';
const $ = id => document.getElementById(id), app = $('app');
const cv = $('game'); let ctx = cv.getContext('2d'); const mainCtx = ctx; ctx.imageSmoothingEnabled = false;
const W = 288, H = 512, GR = 96, PLAY = H - GR, PW = 52, BX = 84, BW = 44, BH = 28, GRAV = .37, FLAP = -6.4, VMAX = 9.5;
const D = [
  { k: 'easy',   n: 'Easy',    gap: 152, sp: 1.5, dist: 180, amp: 0 },
  { k: 'normal', n: 'Normal',    gap: 128, sp: 1.8, dist: 170, amp: 0 },
  { k: 'hard',   n: 'Hard',     gap: 108, sp: 2.2, dist: 160, amp: 0 },
  { k: 'insane', n: 'Insane',  gap: 96,  sp: 2.7, dist: 150, amp: 20 }];
const ST0 = { games: 0, total: 0, pipes: 0, flaps: 0, time: 0 };
let S = { music: .5, sfx: .8, muted: false, diff: 1, best: {}, st: { ...ST0 } };
try { const o = JSON.parse(localStorage.getItem('peed-v2') || '{}'); S = { ...S, ...o, st: { ...ST0, ...(o.st || {}) } }; } catch (e) {}
if (S.sound === false) S.muted = true; delete S.sound; delete S.vol;
const save = () => { try { localStorage.setItem('peed-v2', JSON.stringify(S)); } catch (e) {} };

const spr = new Image(), sprS = new Image();
let mode = 'menu', bird, pipes, parts, score, tick = 0, gx = 0, bgx = 0, flash = 0, shake = 0, cd = 0, overT = 0, newBest = false;
const dd = () => D[S.diff];
// ---------- graphics presets ----------
const GF = {
  low:    { q: 1,   fx: 0, L: 1, pt: .35, tr: 0,   sh: 0, vg: 0, mo: 0 },
  medium: { q: 1,   fx: 1, L: 2, pt: .6,  tr: 1,   sh: 1, vg: 0, mo: 6 },
  high:   { q: 1.5, fx: 2, L: 3, pt: 1,   tr: 1,   sh: 1, vg: 1, mo: 14 },
  ultra:  { q: 1.75, fx: 3, L: 3, pt: 1.8, tr: 0, sh: 1, vg: 1, mo: 28 }};
const GINFO = { low: 'Max FPS. Minimal effects. Best for older phones.', medium: 'Balanced. Soft glow and light particles.', high: 'Full lighting, shadows, skyline and sharper image.', ultra: 'Spectacular. Sun rays, richer lighting, shadows and details, sharp rendering. Clean bird, no trail.' };
const autoGfx = () => { const hc = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 4, touch = matchMedia('(pointer:coarse)').matches; return hc <= 3 || mem <= 2 ? 'low' : touch ? (hc >= 8 ? 'high' : 'medium') : hc >= 8 ? 'ultra' : 'high'; };
if (!GF[S.gfx]) S.gfx = autoGfx();
let G = GF[S.gfx], QS = 1;
function applyRes() { QS = Math.min(G.q, Math.max(1, window.devicePixelRatio || 1)); cv.width = Math.round(W * QS); cv.height = Math.round(H * QS); ctx.imageSmoothingEnabled = false; }
function setGfx(n) { if (!GF[n]) return; S.gfx = n; G = GF[n]; app.dataset.gfx = n; for (const k in tiles) delete tiles[k]; applyRes(); save(); }


// ---------- audio ----------
let ac, master, musicG, sfxG, noiseBuf, rawScream = null, screamBuf = null, screamBusy = false, mouthT = 0, scrSrc = null, scrG = null, duckT = 0, decoding = false, duck = 1, pauseDuck = 1, musicOn = false, nextT = 0, stepI = 0;
const SCREAM_URL = 'assets/scream.mp3'; let SCREAM_LEN = .89;
const screamEl = new Audio(); screamEl.preload = 'auto';
function decodeScream() { if (!rawScream || screamBuf || decoding) return; decoding = true; const b = rawScream.slice(0), ok = x => { screamBuf = x; SCREAM_LEN = x.duration; }; try { const C = ac || new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 44100), p = C.decodeAudioData(b, ok, () => {}); if (p && p.catch) p.catch(() => {}); } catch (e) {} }
function audioInit() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    master = ac.createGain(); musicG = ac.createGain(); sfxG = ac.createGain();
    musicG.connect(master); sfxG.connect(master); master.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    applyVol(); ac.resume(); decodeScream(); startMusic();
  } catch (e) { ac = null; }
}
function applyVol() {
  if (!ac) return; const t = ac.currentTime;
  master.gain.setTargetAtTime(S.muted ? 0 : 1, t, .03); musicG.gain.setTargetAtTime(S.music * .5 * duck * pauseDuck, t, .08); sfxG.gain.setTargetAtTime(S.sfx, t, .02);
}
function toggleMute() { S.muted = !S.muted; save(); applyVol(); refreshSettings(); }
function beep(f, d, type = 'square', vol = .1, slide = 0) {
  if (!ac || S.muted || S.sfx <= 0) return;
  try {
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
    o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.linearRampToValueAtTime(f + slide, t + d);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + d); o.connect(g); g.connect(sfxG); o.start(t); o.stop(t + d);
  } catch (e) {}
}
// original arcade loop: 152 BPM, A minor (Am - F - C - G), 16th-note scheduler
const STEP = 60 / 152 / 4, hz = n => 440 * Math.pow(2, (n - 69) / 12);
const CHORD = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]], BASS = [45, 41, 36, 43];
const LEAD = [[76, 0, 72, 0, 76, 0, 79, 0, 76, 0, 72, 0, 71, 0, 72, 0], [77, 0, 72, 0, 77, 0, 81, 0, 77, 0, 72, 0, 69, 0, 72, 0],
  [76, 0, 72, 0, 76, 0, 79, 0, 84, 0, 79, 0, 76, 0, 72, 0], [74, 0, 71, 0, 74, 0, 79, 0, 74, 0, 71, 0, 67, 0, 71, 74]];
function tone(type, f, t, d, v, to) { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + d); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0008, t + d); o.connect(g); g.connect(musicG); o.start(t); o.stop(t + d + .02); }
function noise(t, d, v, f, type) { const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; fl.type = type; fl.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0008, t + d); s.connect(fl); fl.connect(g); g.connect(musicG); s.start(t); s.stop(t + d + .02); }
function playStep(i, t) {
  if (S.music <= 0 || S.muted) return; const bar = (i >> 4) & 3, s = i & 15, m = LEAD[bar][s], full = G.fx > 0;
  if (m) tone('square', hz(m), t, STEP * 1.8, .08);
  if (full) tone('sawtooth', hz(CHORD[bar][s % 3] + 12), t, STEP * .9, .022);
  if (s % 2 === 0) tone('triangle', hz(BASS[bar] + (s % 8 === 6 ? 12 : 0)), t, STEP * 1.8, .24);
  if (s % 4 === 0) tone('sine', 150, t, .13, .55, 42);
  if (s === 4 || s === 12) noise(t, .1, .22, 1800, 'bandpass');
  if (full && s % 2 === 1) noise(t, .03, s % 4 === 3 ? .08 : .05, 7000, 'highpass');
}
function startMusic() { if (musicOn || !ac) return; musicOn = true; nextT = ac.currentTime + .15; setInterval(() => { if (!ac || ac.state !== 'running') { nextT = Math.max(nextT, ac ? ac.currentTime : 0); return; } while (nextT < ac.currentTime + .25) { playStep(stepI, nextT); nextT += STEP; stepI = (stepI + 1) % 64; } }, 40); }
function scream(full) {
  audioInit();
  if (!S.muted && S.sfx > 0) {
    if (scrSrc && ac) { const o = scrSrc, g = scrG; try { g.gain.cancelScheduledValues(0); g.gain.setTargetAtTime(0, ac.currentTime, .004); o.stop(ac.currentTime + .03); } catch (e) {} scrSrc = null; }
    try { screamEl.pause(); } catch (e) {}
    if (ac && screamBuf) { const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = screamBuf; s.connect(g); g.connect(sfxG); s.start(); scrSrc = s; scrG = g; s.onended = () => { if (scrSrc === s) scrSrc = null; }; }
    else { screamEl.currentTime = 0; screamEl.volume = Math.min(1, S.sfx); const p = screamEl.play(); if (p && p.catch) p.catch(() => {}); }
  }
  mouthT = SCREAM_LEN; bird.sc = Math.max(bird.sc, .35);
  if (full) { duck = .3; applyVol(); screamFx(); clearTimeout(duckT); duckT = setTimeout(() => { duck = 1; applyVol(); }, SCREAM_LEN * 1000); }
}

// ---------- particles ----------
function P(x, y, n, cols, spd, life, size, g = .1, glow = true) {
  for (let i = 0, m = Math.ceil(n * G.pt); i < m; i++) {
    const a = Math.random() * 6.28, s = Math.random() * spd;
    parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: life * (.6 + Math.random() * .4), max: life, c: cols[i % cols.length], s: size * (.6 + Math.random() * .6), g, glow });
  }
}

// ---------- game flow ----------
function reset() { bird = { y: PLAY / 2 - 20, v: 0, rot: 0, wf: 0, sc: 0, spin: 0, mouth: 0 }; pipes = []; parts = []; trail = []; rings = []; waves = []; hitP = null; hs = 0; mouthT = 0; score = 0; newBest = false; }
function setMode(m) { mode = m; $('screamBtn').classList.toggle('show', m !== 'over' && m !== 'pause'); $('pauseBtn').classList.toggle('show', m === 'ready' || m === 'play' || m === 'count'); }
function panel(id) { document.querySelectorAll('.panel').forEach(p => p.classList.toggle('show', p.id === id)); }
function startGame() { pauseDuck = 1; applyVol(); reset(); bgx = 0; trans = 1; setMode('ready'); panel(null); }
function toMenu() { pauseDuck = 1; applyVol(); reset(); trans = 1; setMode('menu'); panel('menu'); refreshMenu(); }
function pause() { if (mode === 'play' || mode === 'ready' || mode === 'count') { pauseDuck = .3; applyVol(); setMode('pause'); panel('pause'); save(); } }
function resume() { pauseDuck = 1; applyVol(); panel(null); cd = 120; setMode('count'); }

function flap() {
  if (mode === 'count') buf = 1;
  if (mode === 'ready') setMode('play');
  if (mode === 'play') {
    bird.v = FLAP; S.st.flaps++;
    scream(false);
  }
}
function die() {
  mode = 'over'; overT = 0; $('screamBtn').classList.remove('show'); flash = 1; shake = G.fx ? 9 : 4; $('pauseBtn').classList.remove('show');
  bird.v = Math.min(bird.v, -3); hs = 5; bird.spin = (Math.random() < .5 ? -1 : 1) * .16; P(BX + 16, bird.y, 14, ['#FFFFFF', '#FF6347', '#10150A'], 5.5, 26, 3, .2); rings.push({ x: BX, y: bird.y, r: 6, l: 24, c: '#FF6347' });
  P(BX, bird.y, 26, ['#FFFFFF', '#CCFF00', '#FF6347', '#10150A'], 4.5, 40, 4, .15);
  beep(190, .35, 'sawtooth', .14, -130);
  const k = dd().k; S.st.games++; S.st.total += score;
  if (score > (S.best[k] || 0)) { S.best[k] = score; newBest = score > 0; }
  save();
}
function showOver() {
  const T = [10, 20, 30, 50], M = ['🥉', '🥈', '🥇', '💎'], i = T.filter(t => score >= t).length, nxt = T[i], med = $('oMedal');
  med.textContent = i ? M[i - 1] : ''; med.classList.remove('pop'); void med.offsetWidth; med.classList.add('pop');
  $('oBest').textContent = S.best[dd().k] || 0; $('oNew').classList.toggle('on', newBest);
  $('oDiff').textContent = 'Mode: ' + dd().n + (nxt ? ' · Next medal at ' + nxt : ' · Max medal!');
  const el = $('oScore'); el.textContent = 0; panel('over');
  if (score) { const t0 = performance.now(); (function up(t) { const k = Math.min(1, (t - t0) / 700); el.textContent = Math.round(score * (1 - Math.pow(1 - k, 3))); if (k < 1 && mode === 'over') requestAnimationFrame(up); else el.textContent = score; })(t0); }
  beep(newBest ? 988 : 330, .25, 'triangle', .12, newBest ? 300 : 0);
}

// ---------- update ----------
function update() {
  tick++;
  if (mode === 'pause') return;
  if (hs > 0) { hs--; return; }
  const d = dd();
  if (mode !== 'over') { gx = (gx - d.sp) % 24; bgx += d.sp; }
  bird.wf *= .88; bird.sc *= .9; mouthT = Math.max(0, mouthT - 1 / 60); bird.mouth += ((mouthT > 0 ? 1 : 0) - bird.mouth) * .45; for (const w of waves) { w.r += 2.6; w.l--; } waves = waves.filter(w => w.l > 0); pop *= .9; trans = Math.max(0, trans - .035); for (const r of rings) { r.r += 3.2; r.l--; } rings = rings.filter(r => r.l > 0);
  for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.x += p.vx; p.y += p.vy; p.vy += p.g; p.life--; if (p.life <= 0) parts.splice(i, 1); }
  if (mode === 'menu' || mode === 'ready' || mode === 'count') {
    bird.y = PLAY / 2 - 20 + Math.sin(tick / 10) * 6; bird.rot = Math.sin(tick / 10) * .08;
    
    if (mode === 'count' && --cd <= 0) { setMode('play'); bird.v = buf ? FLAP : 0; if (buf) scream(false); buf = 0; }
    return;
  }
  if (mode === 'play') { S.st.time += 1 / 60; if (G.tr && tick % 2 === 0) trail.push({ x: BX - 10, y: bird.y, l: Math.round(24 * G.tr), m: Math.round(24 * G.tr), r: bird.rot }); } for (const t of trail) { t.x -= d.sp; t.l--; } trail = trail.filter(t => t.l > 0);
  if (mode === 'over') { overT++; if (overT === 45) showOver(); if (bird.y >= PLAY - BH / 2) { bird.y = PLAY - BH / 2; bird.rot = Math.min(bird.rot + .05, 1.5); return; } }
  bird.v = Math.min(bird.v + GRAV, VMAX); bird.y += bird.v;
  if (mode === 'over') bird.rot += bird.spin; else bird.rot += (Math.max(-.5, Math.min(1.3, bird.v / 8)) - bird.rot) * .2;
  if (mode !== 'play') return;
  const last = pipes[pipes.length - 1];
  if (!last || last.x < W + 10 - d.dist) { const m = 60 + d.amp; pipes.push({ x: W + 10, base: m + Math.random() * (PLAY - d.gap - 2 * m), top: 0, passed: false, ph: Math.random() * 6 }); }
  const hx = BX - BW / 2 + 8, hw = BW - 16, hy = bird.y - BH / 2 + 5, hh = BH - 10;
  for (const p of pipes) {
    p.x -= d.sp; p.top = p.base + Math.sin(tick / 35 + p.ph) * d.amp;
    if (!p.passed && p.x + PW < BX - BW / 2 + 6) {
      p.passed = true; score++; S.st.pipes++; beep(880, .12, 'square', .07, 220);
      P(BX, bird.y, 10, ['#CCFF00', '#FFFFFF', '#FF6347'], 2.8, 30, 3, 0); rings.push({ x: BX, y: bird.y, r: 6, l: 18, c: '#CCFF00' }); pop = 1;
    }
    if (hx + hw > p.x && hx < p.x + PW && (hy < p.top || hy + hh > p.top + d.gap)) { hitP = p; die(); }
  }
  pipes = pipes.filter(p => p.x > -PW - 10);
  if (mode === 'play' && bird.y + BH / 2 >= PLAY) { bird.y = PLAY - BH / 2; die(); }
  if (bird.y < -20) { bird.y = -20; bird.v = 0; }
}

// ---------- draw ----------
let trail = [], rings = [], waves = [], pop = 0, trans = 1, buf = 0, hs = 0, hitP = null;
const WH = '#FFFFFF', LM = '#CCFF00', RD = '#FF6347', INK = '#10150A';
const rect = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x | 0, y | 0, w | 0, h | 0); };
const hx = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const mix = (a, b, t) => { const A = hx(a), B = hx(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const LD = mix(LM, INK, .22), SKYB = mix(WH, LM, .3);
const vg = ctx.createRadialGradient(W / 2, H / 2, H * .32, W / 2, H / 2, H * .8); vg.addColorStop(0, 'rgba(16,21,10,0)'); vg.addColorStop(1, 'rgba(16,21,10,.22)');
function glow(x, y, r, col, a) { const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, col.replace('A', a)); g.addColorStop(1, col.replace('A', 0)); ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2); }
function layer(f, fn) { fn(0); fn(W); fn(-W); }
const disc = (x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); };

const tiles = {};
function tile(k, fn) {
  let t = tiles[k];
  if (!t) {
    t = document.createElement('canvas'); t.width = Math.round(W * QS); t.height = Math.round(H * QS);
    const c = t.getContext('2d'), sv = bgx; c.scale(QS, QS); c.imageSmoothingEnabled = false;
    ctx = c; bgx = 0; try { fn(); } finally { ctx = mainCtx; bgx = sv; }
    tiles[k] = t;
  }
  return t;
}
function blit(k, f, y0, y1, fn) { const t = tile(k, fn), o = -((bgx * f) % W), q = t.width / W; for (const dx of [0, W]) ctx.drawImage(t, 0, y0 * q, t.width, (y1 - y0) * q, o + dx, y0, W, y1 - y0); }
const mt = (base, amp, col, hl) => { for (let x = 0; x < W; x += 3) { const u = x / W * 6.283, h = Math.sin(u * 3) * amp + Math.sin(u * 7 + 1.3) * amp * .45 + Math.sin(u * 13) * amp * .15, y = PLAY - base - h; ctx.fillStyle = col; ctx.fillRect(x, y, 3, base + h + 10); if (hl) { ctx.fillStyle = hl; ctx.fillRect(x, y, 3, 2); } } };
const cloudsArt = () => layer(0, o => { for (let k = 0; k < 6; k++) { const x = o + k * 48 + 10, y = PLAY - 190 - (k * 29 % 60); ctx.fillStyle = mix(WH, LM, .35); ctx.fillRect(x - 24, y + 9, 52, 6); ctx.fillStyle = WH; disc(x, y, 18); disc(x + 17, y + 4, 14); disc(x - 15, y + 5, 12); if (G.fx >= 2) { ctx.fillStyle = 'rgba(204,255,0,.22)'; disc(x + 6, y + 10, 9); } } });
const cityArt = () => layer(0, o => { const hs = [48, 70, 40, 62, 54, 44]; for (let k = 0; k < 6; k++) { const x = o + k * 48 + 6; rect(x, PLAY - 20 - hs[k], 28, hs[k] + 20, WH); rect(x + 22, PLAY - 20 - hs[k], 6, hs[k] + 20, mix(WH, LM, .5)); rect(x, PLAY - 22 - hs[k], 28, 2, mix(LM, INK, .1)); for (let w = 0; w < hs[k] / 14; w++) { rect(x + 5, PLAY - 30 - w * 14, 5, 6, LM); rect(x + 14, PLAY - 30 - w * 14, 5, 6, (k + w) % 4 ? LM : mix(LM, WH, .6)); } if (G.fx >= 3) rect(x + 2, PLAY - 20 - hs[k], 2, hs[k] + 20, 'rgba(255,255,255,.7)'); } rect(o + 67, PLAY - 98, 2, 8, INK); });
const bushArt = () => layer(0, o => { for (let k = 0; k < 9; k++) { ctx.fillStyle = LD; disc(o + k * 32 + 8, PLAY - 2, 20); ctx.fillStyle = LM; disc(o + k * 32 + 4, PLAY - 8, 13); if (G.fx >= 2) { ctx.fillStyle = 'rgba(255,255,255,.35)'; disc(o + k * 32 - 1, PLAY - 12, 5); } } });
function flock() { ctx.strokeStyle = 'rgba(16,21,10,.35)'; ctx.lineWidth = 1.5; for (let k = 0; k < 5; k++) { const x = (((k * 83 - tick * (.35 + k * .07)) % (W + 60)) + W + 60) % (W + 60) - 30, y = 70 + k * 24 + Math.sin(tick / 22 + k) * 4, f = Math.sin(tick / 6 + k * 2) * 3; ctx.beginPath(); ctx.moveTo(x - 6, y - 2 + f); ctx.lineTo(x, y + 2); ctx.lineTo(x + 6, y - 2 + f); ctx.stroke(); } }
function blitX() {}
function drawBG() {
  const g = ctx.createLinearGradient(0, 0, 0, PLAY); g.addColorStop(0, WH); g.addColorStop(.5, mix(WH, LM, .1)); g.addColorStop(1, SKYB); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const sx = W * .74, sy = 125 + Math.sin(tick / 90) * 4;
  if (G.fx >= 3) { ctx.save(); ctx.translate(sx, sy); ctx.rotate(tick / 420); ctx.fillStyle = 'rgba(204,255,0,.1)'; for (let k = 0; k < 10; k++) { ctx.rotate(.628); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(320, -24); ctx.lineTo(320, 24); ctx.fill(); } ctx.restore(); }
  if (G.fx >= 1) glow(sx, sy, 100, 'rgba(204,255,0,A)', .6);
  ctx.fillStyle = LM; disc(sx, sy, 24); ctx.fillStyle = WH; disc(sx - 5, sy - 5, 10);
  blit('m1', .05, PLAY - 190, PLAY + 10, () => mt(120, 32, mix(LM, WH, .55), G.fx >= 2 ? WH : 0));
  blit('m2', .1, PLAY - 130, PLAY + 10, () => mt(78, 26, mix(LM, WH, .15), G.fx >= 2 ? mix(LM, WH, .6) : 0));
  if (G.fx >= 2) flock();
  if (G.L >= 2) blit('cl', .14, PLAY - 280, PLAY - 130, cloudsArt);
  if (G.L >= 3) { blit('ci', .3, PLAY - 120, PLAY, cityArt); if (Math.sin(tick / 12) > 0) { const o = -((bgx * .3) % W); rect(o + 66, PLAY - 101, 3, 3, RD); rect(o + W + 66, PLAY - 101, 3, 3, RD); } }
  if (G.L >= 2) blit('bu', .55, PLAY - 40, PLAY + 20, bushArt); else rect(0, PLAY - 14, W, 14, LD);
  for (let k = 0; k < G.mo; k++) { const x = (((k * 71) % W - bgx * .4) % W + W) % W, y = PLAY - 40 - (k * 37) % 240 + Math.sin(tick / 40 + k) * 10, a = .6 + .4 * Math.sin(tick / 15 + k); ctx.globalAlpha = a; rect(x - 1, y - 1, 4, 4, 'rgba(16,21,10,.4)'); rect(x, y, 2, 2, k % 6 ? LM : RD); } ctx.globalAlpha = 1;
}
function drawPipe(x, y, h, flip, pg) {
  ctx.save(); ctx.translate(x, 0);
  const ch = 22, cy = flip ? y + h - ch : y;
  if (G.sh) { ctx.fillStyle = 'rgba(16,21,10,.16)'; ctx.fillRect(9, y, PW - 6, h); }
  ctx.fillStyle = pg; ctx.fillRect(3, y, PW - 6, h);
  ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(9, y, 3, h); ctx.fillStyle = 'rgba(16,21,10,.2)'; ctx.fillRect(PW - 13, y, 5, h);
  ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.strokeRect(3, y, PW - 6, h);
  ctx.fillStyle = pg; ctx.fillRect(0, cy, PW, ch); ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.fillRect(5, cy + 2, 4, ch - 4); ctx.fillStyle = 'rgba(16,21,10,.22)'; ctx.fillRect(PW - 9, cy + 2, 6, ch - 4);
  ctx.fillStyle = RD; ctx.fillRect(0, flip ? cy + ch - 5 : cy, PW, 5); ctx.strokeRect(0, cy, PW, ch);
  ctx.restore();
}
function groundArt() {
  rect(0, PLAY, W, GR, WH);
  const lb = mix(WH, LM, .6); for (let r = 0; r < 3; r++) for (let x = -((bgx + r * 18) % 36) - 36; x < W + 36; x += 36) rect(x, PLAY + 36 + r * 18, 18, 8, lb);
  rect(0, PLAY, W, 16, LM); ctx.fillStyle = LD;
  for (let x = -(bgx % 24) - 24; x < W + 24; x += 24) { ctx.beginPath(); ctx.moveTo(x, PLAY + 4); ctx.lineTo(x + 12, PLAY + 4); ctx.lineTo(x + 4, PLAY + 16); ctx.lineTo(x - 8, PLAY + 16); ctx.fill(); }
  rect(0, PLAY + 16, W, 4, RD); rect(0, PLAY + 20, W, 2, INK); rect(0, PLAY, W, 2, INK);
  if (G.sh) rect(0, PLAY + 22, W, 8, 'rgba(16,21,10,.1)');
  if (G.fx >= 2) { for (let x = 3; x < W; x += 14) rect(x, PLAY - 4, 2, 4, LD); for (let k = 0; k < 22; k++) rect((((k * 37 - bgx) % W) + W) % W, PLAY + 28 + (k * 13) % 60, 4, 2, 'rgba(90,60,30,.35)'); rect(0, PLAY + 3, W, 1, 'rgba(255,255,255,.7)'); }
}
function drawGround() { blit('gr', 1, PLAY - 6, H, groundArt); }
function text(t, x, y, size, fill = WH, sc = 1, al = 1) {
  ctx.save(); ctx.globalAlpha = al; ctx.translate(x, y); ctx.scale(sc, sc); ctx.font = `${size}px "Press Start 2P",monospace`; ctx.textAlign = 'center'; ctx.lineJoin = 'round';
  ctx.lineWidth = size / 3.2; ctx.strokeStyle = INK; ctx.strokeText(t, 0, 0); ctx.fillStyle = fill; ctx.fillText(t, 0, 0); ctx.restore();
}
function spriteAt(x, y, rot) {
  const nw = spr.naturalWidth; if (!(spr.complete && nw)) { rect(x - BW / 2, y - BH / 2, BW, BH, LM); return; }
  const w = BW + 14, h = w * spr.naturalHeight / nw, m = (sprS.complete && sprS.naturalWidth) ? bird.mouth : 0;
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  if (m < .98) { ctx.globalAlpha = 1 - m; ctx.drawImage(spr, -w / 2, -h / 2, w, h); }
  if (m > .02) { ctx.globalAlpha = m; ctx.drawImage(sprS, -w / 2, -h / 2, w, h); }
  ctx.restore(); ctx.imageSmoothingEnabled = false;
}
function screamFx() {
  bird.sc = 1; shake = Math.max(shake, 3);
  waves.push({ r: 8, l: 22, c: RD, t: 'AAAAA!' }, { r: 3, l: 22, c: LM }, { r: 1, l: 22, c: WH });
  P(BX + 16, bird.y + 6, 8, ['#FF6347', '#CCFF00', '#FFFFFF'], 2.2, 22, 3, 0);
}
function drawBird() {
  const k = Math.max(0, (PLAY - bird.y) / PLAY), sc = 1 + bird.sc * .12;
  if (G.sh) { ctx.fillStyle = `rgba(16,21,10,${.26 - k * .2})`; ctx.beginPath(); ctx.ellipse(BX, PLAY + 7, 19 - k * 9, 4 - k * 2, 0, 0, 7); ctx.fill(); }
  if (G.fx >= 1) glow(BX, bird.y, G.fx >= 3 ? 38 : 62, 'rgba(204,255,0,A)', G.fx >= 3 ? .26 : .5 + bird.wf * .4);
  ctx.save(); ctx.translate(BX, bird.y); ctx.scale(sc, sc); ctx.translate(-BX, -bird.y);
  spriteAt(BX, bird.y, bird.rot);
  ctx.restore();
}
function draw() {
  ctx.setTransform(QS, 0, 0, QS, 0, 0); ctx.save();
  if (shake > .3) { ctx.translate((Math.random() - .5) * shake, (Math.random() - .5) * shake); shake *= .85; }
  drawBG();
  const d = dd(), pg = ctx.createLinearGradient(0, 0, PW, 0); pg.addColorStop(0, LM); pg.addColorStop(.3, mix(LM, WH, .55)); pg.addColorStop(.65, LM); pg.addColorStop(1, LD);
  for (const p of pipes) { drawPipe(p.x, 0, p.top, true, pg); drawPipe(p.x, p.top + d.gap, PLAY - p.top - d.gap, false, pg); }
  if (hitP && mode === 'over' && overT < 14) { ctx.fillStyle = `rgba(255,255,255,${(1 - overT / 14) * .7})`; ctx.fillRect(hitP.x, 0, PW, hitP.top); ctx.fillRect(hitP.x, hitP.top + d.gap, PW, PLAY - hitP.top - d.gap); }
  if (G.fx >= 2) for (const p of pipes) for (const y of [p.top, p.top + d.gap]) { glow(p.x + PW / 2, y, 52, S.diff === 3 ? 'rgba(255,99,71,A)' : 'rgba(255,255,255,A)', .55); if (G.fx >= 3) glow(p.x + PW / 2, y, 70, 'rgba(204,255,0,A)', .35); }
  drawGround();
  if (G.sh) { ctx.fillStyle = 'rgba(16,21,10,.13)'; for (const p of pipes) { ctx.beginPath(); ctx.moveTo(p.x + 3, PLAY); ctx.lineTo(p.x + PW - 3, PLAY); ctx.lineTo(p.x + PW + 22, PLAY + 20); ctx.lineTo(p.x + 22, PLAY + 20); ctx.fill(); } }
  if (G.fx >= 3 && mode === 'play') { ctx.fillStyle = 'rgba(16,21,10,.12)'; for (let k = 0; k < 6; k++) ctx.fillRect(((k * 97 - bgx * 3) % W + W) % W, 40 + k * 70 + (k * 31 % 40), 30 + k * 6, 1); }
  for (const r of rings) { ctx.globalAlpha = r.l / 24; if (G.fx >= 2) { ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, 7); ctx.stroke(); } ctx.strokeStyle = r.c; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, 7); ctx.stroke(); } ctx.globalAlpha = 1;
  for (const t of trail) { const a = t.l / t.m; ctx.globalAlpha = a; rect(t.x - 4 * a - 1, t.y - 4 * a - 1, 8 * a + 2, 8 * a + 2, 'rgba(16,21,10,.35)'); rect(t.x - 4 * a, t.y - 4 * a, 8 * a, 8 * a, LM); } ctx.globalAlpha = 1;
  for (const p of parts) { ctx.globalAlpha = Math.max(0, p.life / p.max); if (G.fx >= 2) rect(p.x - 1, p.y - 1, p.s + 2, p.s + 2, 'rgba(16,21,10,.5)'); rect(p.x, p.y, p.s, p.s, p.c); } ctx.globalAlpha = 1;
  drawBird();
  for (const w of waves) { const a = w.l / 22, r = Math.max(.5, w.r); ctx.globalAlpha = a; ctx.lineCap = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(BX + 14, bird.y + 6, r, -.9, .9); ctx.stroke(); ctx.strokeStyle = w.c; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.arc(BX + 14, bird.y + 6, r, -.9, .9); ctx.stroke(); if (w.t) text(w.t, BX + 56, bird.y + 36 - (22 - w.l) * .9, 10, RD); } ctx.globalAlpha = 1;
  if (G.vg) { ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H); }
  if (mode === 'play' || mode === 'over' || mode === 'pause') { text(score, W / 2, 84, 30, pop > .35 ? RD : WH, 1 + pop * .35); text(d.n.toUpperCase() + '  BEST ' + (S.best[d.k] || 0), W / 2, 108, 7, WH); }
  if (mode === 'ready') { text(score, W / 2, 84, 30); text('GET READY', W / 2, 150, 20, LM, 1, .75 + .25 * Math.sin(tick / 8)); text('TAP TO FLAP', W / 2, 330, 14); text('or press SPACE', W / 2, 356, 8, LM); }
  if (mode === 'count') text(Math.ceil(cd / 40), W / 2, 200, 48, LM, 1 + ((cd % 40) / 40) * .5);
  ctx.restore();
  if (flash > 0) { ctx.fillStyle = `rgba(255,99,71,${flash * .55})`; ctx.fillRect(0, 0, W, H); ctx.fillStyle = `rgba(255,255,255,${flash * .6})`; ctx.fillRect(0, 0, W, H); flash -= .06; }
  if (trans > 0) { const e = 1 - trans; ctx.fillStyle = LM; ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.arc(BX, bird.y, 8 + e * e * 460, 0, 7, true); ctx.fill('evenodd'); }
}

// ---------- menus ----------
function refreshMenu() {
  $('chips').innerHTML = D.map((d, i) => `<button class="chip${i === S.diff ? ' on' : ''}" data-act="diff" data-i="${i}">${d.n}</button>`).join('');
  $('menuBest').textContent = `Best (${dd().n}): ${S.best[dd().k] || 0}`;
}
function refreshGfx() { $('gfxChips').innerHTML = Object.keys(GF).map(n => `<button class="chip${n === S.gfx ? ' on' : ''}" data-act="preset" data-i="${n}">${n[0].toUpperCase() + n.slice(1)}</button>`).join(''); $('gfxInfo').textContent = GINFO[S.gfx] + ' Recommended for this device: ' + autoGfx() + '.'; }
function refreshSettings() { document.querySelectorAll('[data-act=sound]').forEach(b => { b.textContent = S.muted ? '🔇 Sound: Off' : '🔊 Sound: On'; }); document.querySelectorAll('[data-vol]').forEach(i => { i.value = S[i.dataset.vol] * 100; }); $('muteBtn').textContent = S.muted ? '🔇' : '🔊'; }
function refreshStats() {
  const s = S.st, r = (a, b) => `<tr><td>${a}</td><td>${b}</td></tr>`;
  $('statBody').innerHTML = '<table>' + D.map(d => r('Best ' + d.n, S.best[d.k] || 0)).join('') +
    r('Games played', s.games) + r('Average score', s.games ? (s.total / s.games).toFixed(1) : '0') +
    r('Pipes passed', s.pipes) + r('Total flaps', s.flaps) + r('Play time', Math.floor(s.time / 60) + ' min ' + Math.floor(s.time % 60) + ' s') + '</table>';
}
app.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  beep(660, .06, 'square', .06);
  switch (b.dataset.act) {
    case 'play': case 'retry': startGame(); break;
    case 'diff': S.diff = +b.dataset.i; save(); refreshMenu(); break;
    case 'settings': refreshSettings(); panel('settings'); break;
    case 'gfx': refreshGfx(); panel('gfx'); break;
    case 'preset': setGfx(b.dataset.i); refreshGfx(); break;
    case 'stats': refreshStats(); panel('stats'); break;
    case 'sound': case 'mute': toggleMute(); break;
    case 'scream': scream(true); break;
    case 'resetStats': if (confirmReset) { S.st = { ...ST0 }; S.best = {}; save(); confirmReset = false; } else { confirmReset = true; b.textContent = 'Tap again to confirm'; setTimeout(() => { confirmReset = false; b.textContent = 'Reset stats'; }, 2500); } refreshStats(); break;
    case 'menu': save(); toMenu(); break;
    case 'pause': pause(); break;
    case 'resume': resume(); break;
  }
});
let confirmReset = false;
document.querySelectorAll('[data-vol]').forEach(i => i.addEventListener('input', e => { S[e.target.dataset.vol] = e.target.value / 100; save(); applyVol(); refreshSettings(); if (e.target.dataset.vol === 'sfx') beep(660, .06); }));

// ---------- input ----------
cv.addEventListener('pointerdown', e => { e.preventDefault(); flap(); });
window.addEventListener('keydown', e => {
  if (e.repeat) return;
  if (['Space', 'ArrowUp', 'KeyW'].includes(e.code)) { e.preventDefault(); if (mode === 'ready' || mode === 'play') flap(); else if (mode === 'over' && overT > 45) startGame(); }
  else if (e.code === 'KeyM') toggleMute();
  else if (e.code === 'KeyV') scream(true);
  else if (e.code === 'KeyP' || e.code === 'Escape') { mode === 'pause' ? resume() : pause(); }
});
document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); if (ac) ac.suspend(); } else if (ac) ac.resume(); });
addEventListener('pagehide', save);
['pointerdown', 'keydown', 'touchend'].forEach(ev => window.addEventListener(ev, audioInit, { capture: true }));
const fit = () => { app.style.fontSize = app.clientWidth / 18 + 'px'; }; addEventListener('resize', fit); fit();


// ---------- loader hookup (HYPER ORBIT V4: see loader.js) ----------
function boot() {
  const AL = window.AurexLoader;
  if (!AL) { spr.src = 'assets/peed.png'; sprS.src = 'assets/peed-scream.png'; panel('menu'); return; }
  addEventListener('aurex:assets', e => { const a = e.detail; if (a.peed) spr.src = a.peed.url; if (a.peedS) sprS.src = a.peedS.url; if (a.scream) { screamEl.src = a.scream.url; if (a.scream.buf) { rawScream = a.scream.buf; decodeScream(); } } });
  addEventListener('aurex:done', () => { if (!spr.src) spr.src = 'assets/peed.png'; if (!sprS.src) sprS.src = 'assets/peed-scream.png'; if (!screamEl.src) screamEl.src = SCREAM_URL; trans = 1; panel('menu'); });
  AL.addTask('graphics', 25000, rep => new Promise(r => requestAnimationFrame(() => { rep(.3); draw(); rep(1); r(); })));
}
// ---------- loop (fixed 60Hz) ----------
reset(); refreshMenu(); setGfx(S.gfx); setMode('menu'); refreshSettings(); boot();
let last = performance.now(), acc = 0;
let fc = 0, ft = last;
(function loop(t) { acc += Math.min(t - last, 100); last = t; fc++; if (t - ft >= 1000) { $('fps').textContent = Math.round(fc * 1000 / (t - ft)); fc = 0; ft = t; } while (acc >= 1000 / 60) { update(); acc -= 1000 / 60; } draw(); requestAnimationFrame(loop); })(last);
})();
