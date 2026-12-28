/* Shop Scramble: game logic. Products live in products.js */
(() => {
'use strict';
const $ = s => document.querySelector(s);
const CATS = SHOP.categories, CAT = Object.fromEntries(CATS.map(c => [c.id, c]));
const LEVELS = [
  { name: 'Book Nook',   feature: 'books', shelves: ['books', 'apps'],                    goal: 8,  speed: 1.0,  maxAlive: 1 },
  { name: 'App Arcade',  feature: 'apps',  shelves: ['books', 'apps', 'music'],           goal: 10, speed: 1.12, maxAlive: 2 },
  { name: 'Music Booth', feature: 'music', shelves: ['books', 'apps', 'music'],           goal: 12, speed: 1.24, maxAlive: 2 },
  { name: 'Font Studio', feature: 'fonts', shelves: ['books', 'apps', 'music', 'fonts'],  goal: 13, speed: 1.36, maxAlive: 3 },
  { name: 'Game Zone',   feature: 'games', shelves: ['books', 'apps', 'music', 'fonts', 'games'], goal: 15, speed: 1.5, maxAlive: 3 }
];
const ENDLESS = { name: 'Endless Shop', feature: null, shelves: CATS.map(c => c.id), goal: Infinity, speed: 1.15, maxAlive: 2 };
const DECOR = [
  { id: 'trail',   name: 'Sparkle Trail',    desc: 'The shopkeeper leaves sparkles when she runs.', cost: 20 },
  { id: 'rainbow', name: 'Rainbow Shelves',  desc: 'Pastel rainbow shelf signs.',           cost: 40 },
  { id: 'confetti',name: 'Confetti Party',   desc: 'Extra confetti on every shelf.',        cost: 60 }
];

/* ---------- save ---------- */
const KEY = 'smiles-shop-scramble-v1';
const DEF = { unlocked: 1, stars: {}, endlessBest: 0, coins: 0, owned: [], on: [], seenIntro: false,
  settings: { sound: true, music: true, reduceMotion: matchMedia('(prefers-reduced-motion: reduce)').matches, highContrast: false, largeText: false, assist: false, speak: true } };
let save;
try { save = Object.assign({}, DEF, JSON.parse(localStorage.getItem(KEY) || '{}')); save.settings = Object.assign({}, DEF.settings, save.settings); }
catch (e) { save = structuredClone(DEF); }
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) {} };
const S = () => save.settings;

/* ---------- announcements ---------- */
let liveT = 0;
function say(msg, urgent) { if (!S().speak && !urgent) return; const el = urgent ? $('#sr-alert') : $('#sr-live'); el.textContent = ''; clearTimeout(liveT); liveT = setTimeout(() => el.textContent = msg, 30); }
window.SSAnnounce = (msg) => say(msg, true);
const PRO_FROM = 3;
function proUnlocked() { return !!(window.SSStore && window.SSStore.isUnlocked()); }
function needsPro(i) { return (i < 0 || i >= PRO_FROM) && !proUnlocked(); }
function openPro(trigger) { if (window.SSStore) window.SSStore.open(trigger || document.activeElement); }

/* ---------- audio ---------- */
let AC = null, master, sfxG, musG, musTimer = null, nextNote = 0, step = 0;
function audio() {
  if (AC) { if (AC.state === 'suspended') AC.resume(); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    master = AC.createGain(); master.gain.value = 0.8; master.connect(AC.destination);
    sfxG = AC.createGain(); sfxG.gain.value = 0.5; sfxG.connect(master);
    musG = AC.createGain(); musG.gain.value = 0.16; musG.connect(master);
  } catch (e) { AC = null; }
}
function tone(f, t0, dur, type = 'sine', vol = 0.5, out = sfxG, slide = 0) {
  if (!AC) return;
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t0); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, f * slide), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(out); o.start(t0); o.stop(t0 + dur + 0.05);
}
const SFX = {
  catch() { const t = AC.currentTime; tone(660, t, .1, 'triangle', .4); tone(990, t + .06, .12, 'triangle', .35); },
  shelf(c) { const t = AC.currentTime, b = 523 * Math.pow(2, Math.min(c, 8) / 12); [0, 4, 7, 12].forEach((s, i) => tone(b * Math.pow(2, s / 12), t + i * .055, .18, 'square', .14)); },
  wrong() { const t = AC.currentTime; tone(240, t, .18, 'sawtooth', .18, sfxG, .6); tone(180, t + .14, .2, 'sawtooth', .16, sfxG, .7); },
  juggle(n) { const t = AC.currentTime; tone(300 + n * 60, t, .22, 'sine', .45, sfxG, 2.2); },
  bounce() { const t = AC.currentTime; tone(160, t, .12, 'sine', .35, sfxG, .5); },
  miss() { const t = AC.currentTime; tone(392, t, .15, 'triangle', .3); tone(330, t + .14, .15, 'triangle', .3); tone(262, t + .28, .3, 'triangle', .3); },
  win() { const t = AC.currentTime; [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, t + i * .11, .25, 'square', .16)); tone(1568, t + .7, .5, 'triangle', .25); },
  click() { const t = AC.currentTime; tone(880, t, .06, 'triangle', .2); }
};
function sfx(n, a) { if (!S().sound || !AC) return; try { SFX[n](a); } catch (e) {} }
const CH = [[261.6, 329.6, 392], [349.2, 440, 523.3], [392, 493.9, 587.3], [220, 261.6, 329.6]];
const PENTA = [523.3, 587.3, 659.3, 784, 880, 1046.5];
function musicTick() {
  if (!AC) return;
  const spb = 60 / 116 / 2;
  while (nextNote < AC.currentTime + 0.25) {
    const bar = Math.floor(step / 8) % 4, ch = CH[bar], s = step % 8;
    if (s === 0 || s === 4) tone(ch[0] / 2, nextNote, spb * 3, 'triangle', .5, musG);
    if (s % 2 === 1) ch.forEach(f => tone(f, nextNote, spb * .8, 'sine', .12, musG));
    const mel = [0, 2, 4, 2, 3, 1, 5, 4][(step * 3 + bar) % 8];
    if (s !== 7 && (s % 2 === 0 || (step % 5 === 0))) tone(PENTA[(mel + bar) % 6], nextNote, spb * 1.4, 'square', .07, musG);
    nextNote += spb; step++;
  }
}
function musicOn(on) {
  if (on && S().music && AC) { if (!musTimer) { nextNote = AC.currentTime + .05; musTimer = setInterval(musicTick, 90); } }
  else if (musTimer) { clearInterval(musTimer); musTimer = null; }
}

/* ---------- product icons (drawn, no external art) ---------- */
const ICON_W = 128, ICON_H = 140, RES = 2;
function wrap(ctx, text, maxW) {
  const words = text.split(' '), lines = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur); return lines;
}
function fitText(ctx, text, maxW, maxLines, size, weight = '900', family = 'Trebuchet MS, sans-serif') {
  for (let s = size; s >= 9; s--) { ctx.font = `${weight} ${s}px ${family}`; const l = wrap(ctx, text, maxW); if (l.length <= maxLines && l.every(x => ctx.measureText(x).width <= maxW)) return { lines: l, s }; }
  ctx.font = `${weight} 9px ${family}`; return { lines: wrap(ctx, text, maxW).slice(0, maxLines), s: 9 };
}
function drawLines(ctx, fl, cx, cy, color, stroke) {
  const lh = fl.s * 1.08, y0 = cy - (fl.lines.length - 1) * lh / 2;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  fl.lines.forEach((l, i) => { if (stroke) { ctx.lineWidth = 3; ctx.strokeStyle = stroke; ctx.strokeText(l, cx, y0 + i * lh); } ctx.fillStyle = color; ctx.fillText(l, cx, y0 + i * lh); });
}
function hue(str) { let h = 0; for (const c of str) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
function paw(ctx, x, y, r, col) { ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(x, y + r * .35, r * .62, r * .5, 0, 0, 7); ctx.fill(); [[-.6, -.3], [-.22, -.68], [.22, -.68], [.6, -.3]].forEach(([a, b]) => { ctx.beginPath(); ctx.arc(x + a * r, y + b * r, r * .24, 0, 7); ctx.fill(); }); }
function makeIcon(p, i) {
  const c = document.createElement('canvas'); c.width = ICON_W * RES; c.height = ICON_H * RES;
  const x = c.getContext('2d'); x.scale(RES, RES); x.lineJoin = 'round';
  const h = hue(p.title), base = CAT[p.cat].color;
  const shadow = () => { x.fillStyle = 'rgba(60,30,20,.18)'; x.beginPath(); x.ellipse(64, 132, 40, 6, 0, 0, 7); x.fill(); };
  shadow();
  if (p.cat === 'books') {
    x.fillStyle = '#3b2a2a'; x.beginPath(); x.roundRect(22, 6, 86, 118, 8); x.fill();
    const g = x.createLinearGradient(0, 8, 0, 120); g.addColorStop(0, '#2f6f8f'); g.addColorStop(1, '#1d3f5a');
    x.fillStyle = g; x.beginPath(); x.roundRect(26, 9, 79, 111, 6); x.fill();
    x.fillStyle = 'rgba(255,255,255,.18)'; x.fillRect(26, 9, 9, 111);
    x.strokeStyle = '#ffd98a'; x.lineWidth = 2; x.beginPath(); x.roundRect(40, 16, 58, 97, 4); x.stroke();
    x.fillStyle = '#ffd98a'; x.beginPath(); x.ellipse(69, 34, 10, 13, 0, 0, 7); x.fill(); x.fillStyle = '#2f6f8f'; x.beginPath(); x.ellipse(69, 34, 7, 10, 0, 0, 7); x.fill();
    drawLines(x, fitText(x, p.title, 54, 4, 14), 69, 76, '#fff');
    x.fillStyle = '#ff8fab'; x.beginPath(); x.moveTo(90, 118); x.lineTo(90, 132); x.lineTo(95, 127); x.lineTo(100, 132); x.lineTo(100, 118); x.fill();
  } else if (p.cat === 'apps') {
    x.fillStyle = '#3b2a2a'; x.beginPath(); x.roundRect(20, 4, 88, 88, 24); x.fill();
    const g = x.createLinearGradient(24, 8, 104, 88); g.addColorStop(0, `hsl(${h},75%,66%)`); g.addColorStop(1, `hsl(${(h + 40) % 360},70%,48%)`);
    x.fillStyle = g; x.beginPath(); x.roundRect(24, 8, 80, 80, 21); x.fill();
    x.fillStyle = 'rgba(255,255,255,.25)'; x.beginPath(); x.roundRect(30, 12, 68, 24, 14); x.fill();
    if (/CalmPaws/.test(p.title)) paw(x, 64, 52, 22, '#fff');
    else { const ini = p.title.split(/\s+/).map(w => w[0]).join('').slice(0, 2); x.font = '900 34px Trebuchet MS, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 4; x.strokeStyle = 'rgba(0,0,0,.25)'; x.strokeText(ini, 64, 50); x.fillStyle = '#fff'; x.fillText(ini, 64, 50); }
    x.fillStyle = '#fffaf2'; x.strokeStyle = '#3b2a2a'; x.lineWidth = 2.5; x.beginPath(); x.roundRect(6, 94, 116, 34, 10); x.fill(); x.stroke();
    drawLines(x, fitText(x, p.title, 108, 2, 14), 64, 111, '#3b2a2a');
  } else if (p.cat === 'music') {
    const vinyl = i % 2 === 0;
    x.fillStyle = '#3b2a2a'; x.beginPath(); x.arc(64, 50, 47, 0, 7); x.fill();
    if (vinyl) {
      x.fillStyle = '#1e1a22'; x.beginPath(); x.arc(64, 50, 44, 0, 7); x.fill();
      x.strokeStyle = 'rgba(255,255,255,.12)'; x.lineWidth = 1; for (let r = 22; r < 43; r += 4) { x.beginPath(); x.arc(64, 50, r, 0, 7); x.stroke(); }
      x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = 3; x.beginPath(); x.arc(64, 50, 36, -2.4, -1.6); x.stroke();
      x.fillStyle = `hsl(${h},70%,62%)`; x.beginPath(); x.arc(64, 50, 17, 0, 7); x.fill();
    } else {
      const g = x.createConicGradient(0, 64, 50); ['#e9f0ff', '#ffd6f0', '#d6fff4', '#fff4c8', '#dcd6ff', '#e9f0ff'].forEach((col, k) => g.addColorStop(k / 5, col));
      x.fillStyle = g; x.beginPath(); x.arc(64, 50, 44, 0, 7); x.fill();
      x.fillStyle = `hsl(${h},60%,70%)`; x.beginPath(); x.arc(64, 50, 17, 0, 7); x.fill();
    }
    x.fillStyle = '#fff'; x.beginPath(); x.arc(64, 50, 4.5, 0, 7); x.fill();
    x.fillStyle = '#3b2a2a'; x.font = '900 16px sans-serif'; x.textAlign = 'center'; x.fillText('♪', 99, 18);
    x.fillStyle = `hsl(${h},80%,92%)`; x.strokeStyle = '#3b2a2a'; x.lineWidth = 2.5; x.beginPath(); x.roundRect(4, 94, 120, 34, 10); x.fill(); x.stroke();
    drawLines(x, fitText(x, p.title, 112, 2, 14), 64, 111, '#3b2a2a');
  } else if (p.cat === 'fonts') {
    x.save(); x.translate(64, 64); x.rotate(-0.06); x.translate(-64, -64);
    x.fillStyle = '#3b2a2a'; x.beginPath(); x.roundRect(14, 8, 100, 112, 10); x.fill();
    x.fillStyle = '#fffdf6'; x.beginPath(); x.roundRect(18, 12, 92, 104, 8); x.fill();
    x.fillStyle = base; x.fillRect(18, 12, 92, 8);
    const fams = ['Georgia, serif', '"Comic Sans MS", cursive', '"Courier New", monospace', 'Impact, sans-serif'];
    x.fillStyle = '#3b2a2a'; x.font = `700 44px ${fams[i % fams.length]}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('Aa', 64, 52);
    x.font = `400 11px ${fams[i % fams.length]}`; x.fillStyle = '#8a6a5a'; x.fillText('abc 123', 64, 80);
    drawLines(x, fitText(x, p.title, 84, 2, 13), 64, 100, '#3b2a2a');
    x.restore();
  } else {
    x.fillStyle = '#3b2a2a'; x.beginPath(); x.roundRect(18, 4, 92, 120, 10); x.fill();
    x.fillStyle = '#8c8fa3'; x.beginPath(); x.roundRect(22, 8, 84, 112, 7); x.fill();
    x.fillStyle = '#6f7286'; for (let k = 0; k < 5; k++) x.fillRect(30 + k * 14, 10, 8, 10);
    const g = x.createLinearGradient(0, 26, 0, 96); g.addColorStop(0, `hsl(${h},80%,70%)`); g.addColorStop(1, `hsl(${(h + 50) % 360},75%,55%)`);
    x.fillStyle = g; x.beginPath(); x.roundRect(28, 26, 72, 72, 6); x.fill();
    x.fillStyle = 'rgba(255,255,255,.85)'; x.beginPath(); x.moveTo(64, 34); for (let k = 1; k <= 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, r = k % 2 ? 6 : 13; x.lineTo(64 + Math.cos(a) * r, 47 + Math.sin(a) * r); } x.fill();
    drawLines(x, fitText(x, p.title, 66, 3, 13), 64, 76, '#fff', 'rgba(40,20,40,.55)');
    x.fillStyle = '#3b2a2a'; x.fillRect(46, 108, 36, 6);
  }
  return c;
}
const PRODUCTS = SHOP.products.map((p, i) => Object.assign({}, p, { idx: i }));
PRODUCTS.forEach((p, i) => { p.icon = makeIcon(p, PRODUCTS.filter(q => q.cat === p.cat).indexOf(p)); });
const iconURL = p => p._url || (p._url = p.icon.toDataURL('image/png'));
const catIconURL = {};
CATS.forEach(c => { const p = PRODUCTS.find(q => q.cat === c.id); catIconURL[c.id] = p ? iconURL(p) : ''; });

/* ---------- sprites (one original cutout; poses are code-only motion) ---------- */
const TAMMY = new Image(); TAMMY.src = 'img/tammy.png';
const TAMMY_W = 339, TAMMY_H = 490;
const BG = new Image(); BG.src = 'img/bg_shop.webp';
const COUNTER_H = 54;

/* ---------- screens ---------- */
let current = 'title', prevScreen = 'title';
function show(id) {
  document.querySelectorAll('.screen').forEach(s => { if (s.id !== 's-game' || id !== 'pause') s.hidden = true; });
  if (id === 'pause') { $('#s-game').hidden = false; }
  const el = $('#s-' + id); el.hidden = false;
  if (id !== 'settings' && id !== 'help') prevScreen = current === 'settings' || current === 'help' ? prevScreen : current;
  current = id;
  if (id === 'levels') renderLevels(); if (id === 'decor') renderDecor(); if (id === 'settings') renderSettings();
  $('.coin-tag').textContent = save.coins || '';
  const f = el.querySelector('h1,h2'); if (f) setTimeout(() => f.focus(), 30);
  if (id === 'game') setTimeout(() => cv.focus && $('#btn-pause').blur(), 0);
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-go]'); if (!b) return; audio(); sfx('click');
  let to = b.dataset.go;
  if (to === 'endless') { if (needsPro(-1)) { openPro(b); return; } return startLevel(-1); }
  if (to === 'back') to = backTarget;
  if (to === 'settings' || to === 'help') backTarget = b.dataset.from === 'pause' ? 'pause' : current;
  if (to === 'intro') introThen = null;
  if (current === 'pause' && to !== 'settings') { game = null; musicOn(false); }
  show(to);
});
let backTarget = 'title', introThen = null;

function renderLevels() {
  const ol = $('#level-list'); ol.innerHTML = '';
  LEVELS.forEach((L, i) => {
    const li = document.createElement('li'), b = document.createElement('button');
    const proLock = i >= PRO_FROM && !proUnlocked();
    const locked = !proLock && i + 1 > save.unlocked && !S().assist, st = save.stars[i + 1] || 0;
    b.className = 'btn'; b.disabled = locked;
    b.innerHTML = `<span>${i + 1}. ${L.name}</span><span class="lv-stars" aria-hidden="true">${proLock || locked ? '🔒' : '★'.repeat(st) + '☆'.repeat(3 - st)}</span>`;
    b.setAttribute('aria-label', `Level ${i + 1}, ${L.name}. ${proLock ? 'Pro Aisles Unlock required.' : locked ? 'Locked.' : st + ' of 3 stars.'}`);
    b.onclick = () => { audio(); sfx('click'); if (proLock) { openPro(b); return; } if (!save.seenIntro) { introThen = i; show('intro'); } else startLevel(i); };
    li.appendChild(b); ol.appendChild(li);
  });
}
$('#intro-next').onclick = () => { audio(); sfx('click'); save.seenIntro = true; persist(); if (introThen !== null) startLevel(introThen); else show('levels'); };

const TOGGLES = [
  ['assist', 'Assist mode', 'Slower products, wider catch, the right shelf glows, and no hearts lost.'],
  ['reduceMotion', 'Reduce motion', 'Fewer particles, no shaking or bouncing effects.'],
  ['highContrast', 'High contrast', 'Bold outlines and plain backgrounds.'],
  ['largeText', 'Large text', 'Bigger words everywhere.'],
  ['speak', 'Screen reader updates', 'Announce catches, shelving and misses.'],
  ['sound', 'Sound effects', ''], ['music', 'Music', '']
];
function renderSettings() {
  const box = $('#toggles'); box.innerHTML = '';
  TOGGLES.forEach(([k, label, d]) => {
    const l = document.createElement('label'); l.className = 'toggle';
    l.innerHTML = `<span>${label}${d ? `<small>${d}</small>` : ''}</span><input type="checkbox" role="switch" ${S()[k] ? 'checked' : ''}><span class="sw" aria-hidden="true"></span>`;
    l.querySelector('input').onchange = e => { S()[k] = e.target.checked; persist(); applySettings(); if (k === 'music') musicOn(!!game && e.target.checked); };
    box.appendChild(l);
  });
}
function applySettings() {
  const b = document.body.classList;
  b.toggle('rm', S().reduceMotion); b.toggle('hc', S().highContrast); b.toggle('large-text', S().largeText);
  b.toggle('rainbow', save.on.includes('rainbow'));
  if (game) buildShelves();
}
function renderDecor() {
  $('#d-coins').textContent = save.coins; const box = $('#decor-list'); box.innerHTML = '';
  DECOR.forEach(d => {
    const own = save.owned.includes(d.id), on = save.on.includes(d.id), div = document.createElement('div'); div.className = 'decor-item';
    div.innerHTML = `<span>${d.name}<small>${d.desc}</small></span>`;
    const b = document.createElement('button'); b.className = 'btn small' + (own ? '' : ' primary');
    b.textContent = own ? (on ? 'On' : 'Off') : `Buy 🪙${d.cost}`;
    if (!own) b.innerHTML = `Buy <span aria-hidden="true">🪙</span>${d.cost}<span class="sr-only"> coins for ${d.name}</span>`;
    else b.innerHTML = `${on ? 'On' : 'Off'}<span class="sr-only">: ${d.name}</span>`;
    if (own) b.setAttribute('aria-pressed', on);
    b.disabled = !own && save.coins < d.cost;
    b.onclick = () => { audio(); sfx('click');
      if (!own) { save.coins -= d.cost; save.owned.push(d.id); save.on.push(d.id); say(`${d.name} bought and turned on.`); }
      else if (on) save.on = save.on.filter(x => x !== d.id); else save.on.push(d.id);
      persist(); applySettings(); renderDecor(); };
    div.appendChild(b); box.appendChild(div);
  });
}

/* ---------- canvas ---------- */
const cv = $('#cv'), ctx = cv.getContext('2d'), stage = $('#stage');
const W = 390; let H = 600, scale = 1, dpr = 1;
function resize() {
  const r = stage.getBoundingClientRect(); if (!r.width) return;
  scale = r.width / W; H = Math.max(380, r.height / scale); dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
}
addEventListener('resize', resize);

/* ---------- game state ---------- */
let game = null, last = 0;
const HOLD_MAX = 3, ITEM = 62;
function startLevel(i) {
  if (needsPro(i)) { openPro(); return; }
  audio();
  const L = i < 0 ? ENDLESS : LEVELS[i];
  game = { li: i, L, score: 0, coins: 0, hearts: 3, misses: 0, combo: 0, bestCombo: 0, juggleChain: 0, juggles: 0,
    shelved: 0, perShelf: {}, shelfItems: {}, items: [], held: [], parts: [], pops: [], t: 0, spawnT: 0.6, paused: false, done: false,
    tx: W / 2, x: W / 2, dir: 1, pose: 'idle', poseT: 0, shake: 0, keys: {}, bag: [], trailT: 0 };
  L.shelves.forEach(c => { game.perShelf[c] = 0; game.shelfItems[c] = []; });
  show('game'); resize(); buildShelves(); updateHUD(); updateHolding();
  game.tx = game.x = W / 2;
  toast(L.name + '!', 1.4);
  say(`${L.name}. ${i < 0 ? 'Endless mode.' : 'Shelve ' + L.goal + ' products.'} Shelves: ${L.shelves.map(c => CAT[c].name).join(', ')}.`);
  musicOn(true); last = performance.now();
}
function buildShelves() {
  const box = $('#shelves'); box.innerHTML = '';
  game.L.shelves.forEach((c, k) => {
    const b = document.createElement('button'); b.className = 'shelf'; b.dataset.cat = c;
    b.innerHTML = `<span class="key" aria-hidden="true">${k + 1}</span><img src="${catIconURL[c]}" alt=""><span class="nm">${CAT[c].name}</span><span class="ct"></span><span class="sr-only hintx"></span>`;
    b.style.borderTopColor = CAT[c].color;
    b.onclick = () => { audio(); sortTo(c); };
    box.appendChild(b);
  });
  updateShelves();
}
function updateShelves() {
  if (!game) return;
  const front = game.held[0];
  document.querySelectorAll('.shelf').forEach(b => {
    const c = b.dataset.cat; b.querySelector('.ct').textContent = game.perShelf[c] + ' shelved';
    b.classList.toggle('hint', !!(front && S().assist && front.p.cat === c));
    b.querySelector('.hintx').textContent = ' shelf, key ' + (game.L.shelves.indexOf(c) + 1);
  });
}
function updateHUD() {
  const g = game; if (!g) return;
  $('#hud-hearts').textContent = S().assist ? '♥ Assist' : '♥'.repeat(Math.max(0, g.hearts)) + '♡'.repeat(Math.max(0, 3 - g.hearts));
  $('#hud-hearts').setAttribute('aria-label', S().assist ? 'Assist mode, no hearts lost' : `${g.hearts} hearts left`);
  $('#hud-score').textContent = g.score;
  $('#hud-level').textContent = g.li < 0 ? `Endless · ${g.shelved} shelved` : `${g.li + 1}. ${g.L.name} · ${g.shelved}/${g.L.goal}`;
  $('#hud-bar').style.width = (g.li < 0 ? Math.min(100, (g.t / 120) * 100) : Math.min(100, g.shelved / g.L.goal * 100)) + '%';
}
function updateHolding() {
  const g = game; const el = $('#holding');
  el.innerHTML = g.held.length ? `<span>Holding: <b>${esc(g.held[0].p.title)}</b> (${CAT[g.held[0].p.cat].name})${g.held.length > 1 ? ' +' + (g.held.length - 1) : ''}</span>` : (g.t < 6 ? '<span>Catch the falling products!</span>' : '');
  updateShelves();
}
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let toastT = 0;
function toast(msg, sec = 1) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), sec * 1000); }

function pick() {
  const g = game, L = g.L;
  if (!g.bag.length) {
    const pool = [];
    L.shelves.forEach(c => { const w = L.feature === c ? 3 : 1; for (let k = 0; k < w; k++) pool.push(c); });
    g.bag = pool.sort(() => Math.random() - .5);
  }
  const c = g.bag.pop(), ps = PRODUCTS.filter(p => p.cat === c);
  let p = ps[Math.floor(Math.random() * ps.length)];
  if (ps.length > 1 && g.lastP === p) p = ps[(ps.indexOf(p) + 1) % ps.length];
  g.lastP = p; return p;
}
function speed() { const g = game; let s = g.L.speed * (1 + Math.min(.45, g.t / (g.li < 0 ? 150 : 140))); if (S().assist) s *= .6; return s; }
function spawn() {
  const g = game, s = speed(), p = pick(), side = Math.random() < .3;
  const it = { p, x: side ? (Math.random() < .5 ? 20 : W - 20) : 40 + Math.random() * (W - 80), y: -40, vx: 0, vy: 0, rot: (Math.random() - .5), vr: (Math.random() - .5) * 3, bounces: 0, juggled: false, dead: false, cool: 0 };
  if (side) { it.vx = (it.x < W / 2 ? 1 : -1) * (70 + Math.random() * 70); it.y = H * .25; it.vy = -260 * Math.sqrt(s); }
  else { it.vx = (Math.random() - .5) * 80; it.vy = 20 + Math.random() * 40; }
  g.items.push(it);
}
function floorY() { return H - COUNTER_H; }
function tammyMetrics() {
  const th = 320, tw = (TAMMY.naturalWidth || TAMMY_W) * th / (TAMMY.naturalHeight || TAMMY_H);
  return { th, tw, overlap: Math.round(th * 0.18) };
}
function tammyBox() {
  const g = game, fy = floorY(), m = tammyMetrics();
  const top = fy + m.overlap - m.th;
  return { x: g.x, head: top + m.th * 0.10, chest: fy - 12, w: S().assist ? 66 : 50, top };
}

function catchItem(it) {
  const g = game; it.dead = true; g.held.push({ p: it.p }); g.juggleChain = 0;
  g.score += 10; setPose('catch', .35); sfx('catch'); burst(it.x, it.y, CAT[it.p.cat].color, 6);
  updateHolding(); updateHUD();
  say(`Caught ${it.p.title}, ${CAT[it.p.cat].name}.${g.held.length >= HOLD_MAX ? ' Arms full, shelve something!' : ''}`);
}
function juggleItem(it, fromBop) {
  const g = game; g.juggleChain++; g.juggles++;
  const pts = 25 * g.juggleChain; g.score += pts;
  it.vy = -(380 + Math.random() * 80) * Math.sqrt(speed()) * (S().assist ? 1.1 : 1); it.vx = (W / 2 - it.x) * .5 + (Math.random() - .5) * 120;
  it.bounces = 0; it.cool = .35; it.vr = (Math.random() - .5) * 8;
  setPose('juggle', .45); sfx('juggle', g.juggleChain);
  pop(it.x, it.y - 20, g.juggleChain > 1 ? `Juggle x${g.juggleChain}! +${pts}` : `Juggle! +${pts}`, '#a46be0');
  burst(it.x, it.y, '#ffd34a', 8, 'star'); updateHUD();
  if (fromBop) say(`Bop! Juggle ${g.juggleChain}.`);
}
function bop() {
  const g = game; if (!g || g.paused || g.done) return;
  const tb = tammyBox(); let best = null, bd = 1e9;
  g.items.forEach(it => { if (it.dead) return; const dx = Math.abs(it.x - tb.x), dy = tb.head + 30 - it.y; if (dx < tb.w + 40 && dy > -60 && dy < 200 && dy < bd) { bd = dy; best = it; } });
  if (best) juggleItem(best, true); else setPose('juggle', .3);
}
function sortTo(cat) {
  const g = game; if (!g || g.paused || g.done) return;
  const shelfBtn = document.querySelector(`.shelf[data-cat="${cat}"]`);
  if (!g.held.length) { say('The shopkeeper is not holding anything yet.'); shelfBtn && flash(shelfBtn, 'nope'); return; }
  const h = g.held[0];
  if (h.p.cat !== cat) {
    g.combo = 0; setPose('oops', .6); sfx('wrong'); g.shake = .25; flash(shelfBtn, 'nope');
    pop(g.x, floorY() - 190, `Not ${CAT[cat].name}!`, '#e8705f');
    say(`Oops, ${h.p.title} goes on the ${CAT[h.p.cat].name} shelf.`, true); updateHUD(); return;
  }
  g.held.shift(); g.combo++; g.bestCombo = Math.max(g.bestCombo, g.combo);
  const mult = 1 + Math.floor(g.combo / 3), pts = 50 * mult;
  g.score += pts; g.coins += 1; g.shelved++; g.perShelf[cat]++; g.shelfItems[cat].push(h.p);
  sfx('shelf', g.combo); flash(shelfBtn, 'bump');
  const idx = g.L.shelves.indexOf(cat), sx = (idx + .5) * W / g.L.shelves.length;
  g.items.push({ p: h.p, fly: true, x: g.x, y: floorY() - 100, sx, sy: -30, t: 0, dead: false, rot: 0 });
  pop(g.x, floorY() - 200, g.combo >= 3 ? `Combo x${mult}! +${pts}` : `+${pts}`, '#18a35a');
  if (g.combo > 0 && g.combo % 5 === 0) { setPose('cheer', .6); toast(`${g.combo} in a row!`); }
  if (save.on.includes('confetti')) burst(sx, 10, '#ff8fab', 14, 'conf');
  say(`Shelved ${h.p.title}!${g.combo >= 3 ? ' Combo ' + g.combo + '.' : ''}${g.held.length ? ' Next: ' + g.held[0].p.title + '.' : ''}`);
  updateHolding(); updateHUD();
  if (g.li >= 0 && g.shelved >= g.L.goal) finishLevel();
}
function flash(el, cls) { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
function missItem(it) {
  const g = game; it.dead = true; g.combo = 0; g.juggleChain = 0; g.misses++;
  setPose('oops', .8); sfx('miss'); g.shake = .35;
  pop(it.x, floorY() - 40, 'Rolled away!', '#e8705f');
  if (!S().assist) { g.hearts--; }
  g.parts.push({ roll: true, p: it.p, x: it.x, y: floorY() - 26, vx: it.x < W / 2 ? -160 : 160, life: 1.2, rot: 0 });
  say(`Missed ${it.p.title}.${S().assist ? '' : ' ' + g.hearts + ' hearts left.'}`, true);
  updateHUD();
  if (g.hearts <= 0 && !S().assist) gameOver();
}
function setPose(p, t) { game.pose = p; game.poseT = t; }
function burst(x, y, col, n, kind = 'dot') {
  if (S().reduceMotion) n = Math.ceil(n / 3);
  for (let k = 0; k < n; k++) { const a = Math.random() * 6.28, v = 60 + Math.random() * 160; game.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 80, life: .6 + Math.random() * .4, col: kind === 'conf' ? `hsl(${Math.random() * 360},85%,65%)` : col, kind, r: 3 + Math.random() * 3 }); }
}
function pop(x, y, text, col) { game.pops.push({ x: Math.max(70, Math.min(W - 70, x)), y, text, col, life: 1 }); }

function finishLevel() {
  const g = game; g.done = true; setPose('cheer', 99); sfx('win'); burst(W / 2, H / 2, '#ffd34a', 30, 'conf');
  const stars = g.misses === 0 ? 3 : g.misses <= 2 ? 2 : 1, bonus = stars * 5;
  g.coins += bonus; save.coins += g.coins;
  save.stars[g.li + 1] = Math.max(save.stars[g.li + 1] || 0, stars); save.unlocked = Math.max(save.unlocked, Math.min(LEVELS.length, g.li + 2)); persist();
  setTimeout(() => showRestock(stars, bonus), S().reduceMotion ? 500 : 1300);
}
function showRestock(stars, bonus) {
  const g = game; musicOn(false);
  $('#r-sub').textContent = `${g.L.name} is fully restocked!`;
  $('#r-stars').innerHTML = [0, 1, 2].map(k => `<span class="${k < stars ? '' : 'off'}">★</span>`).join('');
  $('#r-stars').setAttribute('aria-label', `${stars} of 3 stars`); $('#r-stars').setAttribute('role', 'img');
  $('#r-stats').textContent = `Score ${g.score} · Best combo ${g.bestCombo} · Juggles ${g.juggles} · +${g.coins} coins (incl. ${bonus} star bonus)`;
  renderShelfDisplay($('#r-shelf'), g);
  renderLinks($('#r-links'), g);
  const last = g.li >= LEVELS.length - 1; $('#btn-next').textContent = last ? 'Try the Endless Shop' : 'Next Section';
  show('restock');
  say(`Restocked! ${stars} stars. Score ${g.score}.`);
}
function renderShelfDisplay(box, g) {
  box.innerHTML = '';
  g.L.shelves.forEach(c => {
    const uniq = [...new Map(g.shelfItems[c].map(p => [p.title, p])).values()];
    const row = document.createElement('div'); row.className = 'shelf-row';
    row.innerHTML = `<h3>${CAT[c].name} <small>(${g.perShelf[c]})</small></h3><div class="shelf-items" role="list">${uniq.length ? uniq.map(p => `<figure role="listitem"><img src="${iconURL(p)}" alt=""><figcaption>${esc(p.title)}</figcaption></figure>`).join('') : '<p style="margin:4px;font-size:.8em;opacity:.7">Nothing shelved here this time.</p>'}</div>`;
    box.appendChild(row);
  });
}
function renderLinks(box, g) {
  const links = [];
  g.L.shelves.forEach(c => {
    const seen = new Set();
    PRODUCTS.filter(p => p.cat === c && p.link && g.shelfItems[c].some(q => q.title === p.title)).forEach(p => { if (!seen.has(p.link)) { seen.add(p.link); links.push({ url: p.link, text: p.linkText || p.title }); } });
    if (SHOP.shelfLinks[c] && g.perShelf[c] > 0) links.push(SHOP.shelfLinks[c]);
  });
  box.innerHTML = links.length ? '<h3>Shop the real thing</h3>' + links.map(l => `<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.text)} ↗<span class="sr-only"> (opens in a new tab)</span></a>`).join('') : '';
}
function gameOver() {
  const g = game; g.done = true; musicOn(false);
  if (g.li < 0) { save.endlessBest = Math.max(save.endlessBest, g.score); }
  save.coins += g.coins; persist();
  setTimeout(() => {
    $('#o-h').textContent = g.li < 0 ? 'Shift Over!' : "Shop's Closed!";
    $('#o-stats').textContent = `Score ${g.score} · Shelved ${g.shelved} · +${g.coins} coins${g.li < 0 ? ' · Best ' + save.endlessBest : ''}`;
    show('over'); say(`Game over. Score ${g.score}.`, true);
  }, 900);
}
$('#btn-next').onclick = () => { audio(); const i = game.li; const next = i >= LEVELS.length - 1 ? -1 : i + 1; if (needsPro(next)) { openPro($('#btn-next')); return; } startLevel(next); };
const proBtn = $('#btn-pro'); if (proBtn) proBtn.onclick = () => { audio(); sfx('click'); openPro(proBtn); };
const restoreSettings = $('#btn-restore-settings'); if (restoreSettings) restoreSettings.onclick = () => { audio(); if (window.SSStore) window.SSStore.restore(); };
document.addEventListener('prochange', () => { if (current === 'levels') renderLevels(); });
$('#btn-again').onclick = () => startLevel(game.li);
$('#btn-retry').onclick = () => startLevel(game.li);
$('#btn-pause').onclick = () => pause(true);
$('#btn-resume').onclick = () => pause(false);
$('#btn-restart').onclick = () => startLevel(game.li);
$('#btn-quit').onclick = () => { if (game && game.li < 0) { save.endlessBest = Math.max(save.endlessBest, game.score); save.coins += game.coins; persist(); } game = null; musicOn(false); show('title'); };
function pause(on) {
  if (!game || game.done) return; game.paused = on; game.keys = {};
  if (on) { show('pause'); musicOn(false); } else { $('#s-pause').hidden = true; current = 'game'; musicOn(true); last = performance.now(); cv.focus(); }
}
document.addEventListener('visibilitychange', () => { if (document.hidden && game && !game.paused && !game.done) pause(true); });

/* ---------- input ---------- */

let ptr = null;
const toLocal = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale }; };
cv.addEventListener('pointerdown', e => {
  audio(); if (!game || game.paused) return; const p = toLocal(e); cv.setPointerCapture(e.pointerId);
  ptr = { x0: p.x, y0: p.y, t0: performance.now(), drag: false };
  const tb = tammyBox();
  if (Math.abs(p.x - tb.x) < 45 && p.y > tb.head && p.y < floorY()) { ptr.onTammy = true; }
});
cv.addEventListener('pointermove', e => {
  if (!ptr || !game) return; const p = toLocal(e);
  if (Math.abs(p.x - ptr.x0) > 8 && Math.abs(p.x - ptr.x0) > Math.abs(p.y - ptr.y0)) ptr.drag = true;
  if (ptr.drag) game.tx = p.x;
});
cv.addEventListener('pointerup', e => {
  if (!ptr || !game) return; const p = toLocal(e), dx = p.x - ptr.x0, dy = p.y - ptr.y0;
  if (!ptr.drag && dy < -45 && Math.abs(dy) > Math.abs(dx) * .8) {
    const sh = game.L.shelves, ex = ptr.x0 + dx * (Math.abs(dy) > 0 ? (ptr.y0 / Math.abs(dy)) : 1);
    const col = Math.max(0, Math.min(sh.length - 1, Math.floor(Math.max(0, Math.min(W - 1, ex)) / (W / sh.length))));
    sortTo(sh[col]);
  } else if (!ptr.drag && dy > 45 && Math.abs(dy) > Math.abs(dx)) bop();
  else if (!ptr.drag) { if (ptr.onTammy) bop(); else game.tx = p.x; }
  ptr = null;
});
cv.addEventListener('pointercancel', () => ptr = null);
addEventListener('keydown', e => {
  if (!game || current !== 'game' && current !== 'pause') return;
  const k = e.key;
  if (k === 'p' || k === 'P' || k === 'Escape') { e.preventDefault(); pause(!game.paused); return; }
  if (game.paused || game.done) return;
  if (['ArrowLeft', 'ArrowRight', 'a', 'd', 'A', 'D'].includes(k)) { game.keys[k.toLowerCase().replace('arrow', '')] = true; e.preventDefault(); audio(); }
  else if (k === 'ArrowUp' || k === ' ' || k === 'w' || k === 'W') { if (e.target.tagName === 'BUTTON' && k === ' ') return; e.preventDefault(); bop(); }
  else if (/^[1-5]$/.test(k)) { const c = game.L.shelves[+k - 1]; if (c) { e.preventDefault(); audio(); sortTo(c); } }
});
addEventListener('keyup', e => { if (game) game.keys[e.key.toLowerCase().replace('arrow', '')] = false; });

/* ---------- loop ---------- */
function update(dt) {
  const g = game; g.t += dt;
  const s = speed(), grav = 330 * s, fy = floorY();
  // movement
  const kl = g.keys.left || g.keys.a, kr = g.keys.right || g.keys.d;
  if (kl) g.tx = g.x - 60; if (kr) g.tx = g.x + 60;
  const margin = Math.max(88, tammyMetrics().tw * 0.42);
  g.tx = Math.max(margin, Math.min(W - margin, g.tx));
  const d = g.tx - g.x, mv = Math.sign(d) * Math.min(Math.abs(d), 430 * dt);
  g.x += mv; if (Math.abs(mv) > .5) g.dir = Math.sign(mv);
  g.moving = Math.abs(mv) > 1;
  if (g.moving && save.on.includes('trail') && (g.trailT -= dt) < 0) { g.trailT = .05; g.parts.push({ x: g.x - g.dir * 20, y: fy - 10 - Math.random() * 30, vx: 0, vy: -30, life: .5, col: `hsl(${(g.t * 200) % 360},90%,70%)`, kind: 'star', r: 4 }); }
  if (g.poseT > 0) g.poseT -= dt; else g.pose = g.moving ? 'run' : (g.held.length >= HOLD_MAX ? 'juggle' : 'idle');
  // spawn
  if (!g.done) {
    g.spawnT -= dt;
    const alive = g.items.filter(i => !i.dead && !i.fly).length;
    const need = g.li < 0 ? Infinity : g.L.goal - g.shelved - g.held.length;
    const maxA = g.li < 0 ? Math.min(4, g.L.maxAlive + Math.floor(g.t / 40)) : g.L.maxAlive;
    if (g.spawnT <= 0 && alive < maxA && alive < need) { spawn(); g.spawnT = Math.max(.7, (2.1 - g.t / 90) / s); }
  }
  const tb = tammyBox();
  for (const it of g.items) {
    if (it.dead) continue;
    if (it.fly) { it.t += dt * 2.6; const k = Math.min(1, it.t); it.cx = it.x + (it.sx - it.x) * k; it.cy = it.y + (it.sy - it.y) * k - Math.sin(k * Math.PI) * 90; if (k >= 1) { it.dead = true; burst(it.sx, 8, CAT[it.p.cat].color, 8, 'star'); } continue; }
    it.vy += grav * dt; it.x += it.vx * dt; it.y += it.vy * dt; it.rot += it.vr * dt;
    if (it.cool > 0) it.cool -= dt;
    if (it.x < 30) { it.x = 30; it.vx = Math.abs(it.vx) * .8; } if (it.x > W - 30) { it.x = W - 30; it.vx = -Math.abs(it.vx) * .8; }
    if (it.y < -120 && it.vy < 0) it.vy *= .5;
    // tammy contact
    if (it.vy > 0 && it.cool <= 0 && Math.abs(it.x - tb.x) < tb.w && it.y > tb.head && it.y < tb.chest) {
      if (g.held.length < HOLD_MAX) catchItem(it); else juggleItem(it, false);
      continue;
    }
    // floor bounces
    if (it.y > fy - 28) {
      it.y = fy - 28;
      if (it.bounces >= 2) { missItem(it); continue; }
      it.bounces++; it.vy = -Math.abs(it.vy) * (it.bounces === 1 ? .62 : .5); it.vx *= .8; it.vr *= -1;
      sfx('bounce'); if (!S().reduceMotion) burst(it.x, fy - 8, '#d9b48c', 4);
      if (it.bounces === 1) pop(it.x, fy - 60, 'Bounce!', '#b86a45');
    }
  }
  g.items = g.items.filter(i => !i.dead);
  for (const p of g.parts) { p.life -= dt; if (p.roll) { p.x += p.vx * dt; p.rot += p.vx * dt / 25; } else { p.vy += 300 * dt; p.x += p.vx * dt; p.y += p.vy * dt; } }
  g.parts = g.parts.filter(p => p.life > 0);
  for (const p of g.pops) { p.life -= dt * .9; p.y -= 40 * dt; }
  g.pops = g.pops.filter(p => p.life > 0);
  if (g.shake > 0) g.shake -= dt;
  if (g.li < 0) updateHUD();
}
function drawItem(p, x, y, rot, sc = 1) {
  const w = ITEM * sc, h = w * ICON_H / ICON_W;
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  if (S().highContrast) { ctx.fillStyle = '#ffd400'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(-w / 2 - 4, -h / 2 - 4, w + 8, h + 8, 10); ctx.fill(); ctx.stroke(); }
  ctx.drawImage(p.icon, -w / 2, -h / 2, w, h); ctx.restore();
}
function poseMotion(g) {
  let bob = 0, hop = 0, rot = 0, sx = 1, sy = 1;
  // Do not horizontally flip the sprite; that would mirror the Smiles 2322 logo.
  if (S().reduceMotion) return { bob, hop, rot, sx, sy };
  const pose = g.pose, t = g.t, p = Math.max(0, g.poseT);
  if (pose === 'catch') {
    const k = Math.min(1, p / 0.35);
    hop = Math.sin(k * Math.PI) * 20;
  } else if (pose === 'oops') {
    rot = Math.sin(t * 22) * 0.16;
  } else if (pose === 'cheer') {
    hop = Math.abs(Math.sin(t * 8)) * 16;
    const b = Math.sin(t * 8);
    sy = 1 + b * 0.05; sx = 1 - b * 0.03;
  } else if (pose === 'juggle') {
    hop = Math.abs(Math.sin(t * 10)) * 8;
    rot = Math.sin(t * 10) * 0.08;
  } else if (pose === 'run' || g.moving) {
    bob = Math.abs(Math.sin(t * 14)) * 5;
    rot = (g.dir < 0 ? -1 : 1) * 0.16; // lean into the run, logo stays readable
  } else {
    bob = Math.sin(t * 3) * 2.5;
  }
  return { bob, hop, rot, sx, sy };
}
function drawCounter(fy) {
  if (S().highContrast) {
    ctx.fillStyle = '#000'; ctx.fillRect(0, fy, W, 5);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, fy + 5, W, H - fy);
    ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, fy); ctx.lineTo(W, fy); ctx.stroke();
    return;
  }
  const wood = ctx.createLinearGradient(0, fy, 0, H);
  wood.addColorStop(0, '#f0d0a8');
  wood.addColorStop(0.08, '#e6bf91');
  wood.addColorStop(0.09, '#c48a58');
  wood.addColorStop(1, '#8a5a36');
  ctx.fillStyle = wood; ctx.fillRect(0, fy, W, COUNTER_H + 4);
  ctx.fillStyle = '#f3d5ae'; ctx.fillRect(0, fy, W, 7);
  ctx.fillStyle = '#8a5a36'; ctx.fillRect(0, fy + 7, W, 2);
  ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(0, fy + 1, W, 2);
}
function draw() {
  const g = game, fy = floorY(), m = tammyMetrics();
  ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  let sx = 0, sy = 0; if (g.shake > 0 && !S().reduceMotion) { sx = (Math.random() - .5) * 8; sy = (Math.random() - .5) * 6; }
  ctx.translate(sx, sy);
  ctx.clearRect(-10, -10, W + 20, H + 20);
  if (S().highContrast) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H); }
  else if (BG.complete && BG.naturalWidth) { const r = Math.max(W / BG.width, H / BG.height), bw = BG.width * r, bh = BG.height * r; ctx.globalAlpha = .55; ctx.drawImage(BG, (W - bw) / 2, H - bh, bw, bh); ctx.globalAlpha = 1; }
  const n = g.L.shelves.length; ctx.globalAlpha = .1; ctx.fillStyle = '#9b6a43';
  for (let k = 1; k < n; k++) ctx.fillRect(k * W / n - 1, 0, 2, 24); ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(80,40,20,.22)'; ctx.beginPath(); ctx.ellipse(g.x, fy - 2, 48, 8, 0, 0, 7); ctx.fill();
  for (const it of g.items) if (!it.fly) { const a = Math.max(.08, .35 - (fy - it.y) / 1500); ctx.fillStyle = `rgba(80,40,20,${a})`; ctx.beginPath(); ctx.ellipse(it.x, fy - 2, 20, 5, 0, 0, 7); ctx.fill(); }
  const mot = poseMotion(g);
  if (TAMMY.complete && TAMMY.naturalWidth) {
    ctx.save();
    ctx.translate(g.x, fy + m.overlap - mot.bob - mot.hop);
    ctx.rotate(mot.rot);
    ctx.scale(mot.sx, mot.sy);
    ctx.drawImage(TAMMY, -m.tw / 2, -m.th, m.tw, m.th);
    ctx.restore();
  }
  // Hold items at her side, moving with her, so they don't cover the shirt logo or face
  const holdY = fy - 26;
  g.held.forEach((h, k) => drawItem(h.p, g.x + 70 + k * 24, holdY - k * 10, (k - 1) * .12, .58));
  for (const it of g.items) { if (it.fly) drawItem(it.p, it.cx, it.cy, 0, .7); else drawItem(it.p, it.x, it.y, it.rot); }
  for (const p of g.parts) {
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 1.5));
    if (p.roll) drawItem(p.p, p.x, p.y, p.rot, .7);
    else if (p.kind === 'star') { ctx.fillStyle = p.col; star(p.x, p.y, p.r * 1.6); }
    else { ctx.fillStyle = p.col; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill(); }
  }
  ctx.globalAlpha = 1;
  drawCounter(fy);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const p of g.pops) { ctx.globalAlpha = Math.min(1, p.life * 2); ctx.font = `900 ${S().largeText ? 24 : 19}px Trebuchet MS, sans-serif`; ctx.lineWidth = 5; ctx.strokeStyle = '#fff'; ctx.strokeText(p.text, p.x, p.y); ctx.fillStyle = S().highContrast ? '#000' : p.col; ctx.fillText(p.text, p.x, p.y); }
  ctx.globalAlpha = 1;
  const pipY = fy + m.overlap - m.th + 16;
  for (let k = 0; k < HOLD_MAX; k++) { ctx.fillStyle = k < g.held.length ? '#2fa7a2' : 'rgba(255,255,255,.8)'; ctx.strokeStyle = '#1d7c78'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(g.x - 16 + k * 16, pipY, 5, 0, 7); ctx.fill(); ctx.stroke(); }
}
function star(x, y, r) { ctx.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? r * .45 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.fill(); }
function frame(now) {
  requestAnimationFrame(frame);
  if (!game || current !== 'game' && current !== 'pause') return;
  if (!cv.width) resize();
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  if (!game.paused) update(dt);
  if (game) draw();
}
requestAnimationFrame(frame);

window.__game = { products: PRODUCTS, refresh() { updateHUD(); updateHolding(); }, get state() { return game; }, LEVELS, W, get H() { return H; }, get scale() { return scale; }, save: () => save };
applySettings(); show('title');
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
