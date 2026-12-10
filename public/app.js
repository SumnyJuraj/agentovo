'use strict';
/* Agentovo – a fairy-tale 2.5D village. Each terminal with an agent = one floating island with an office. */

// ───────────────────────── helpers ─────────────────────────
const RUG = [5.6, 6.0]; // centre of the rug / rune circle
const TAU = Math.PI * 2, TW = 32, TH = 16, N = 12, WH = 118, M = 0.9, CS = 1.55; // CS = character scale
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
function hash(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function hex2rgb(h) { h = h.slice(1); if (h.length === 3) h = [...h].map((c) => c + c).join(''); const n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
const rgb2hex = (r, g, b) => '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
const _mix = new Map();
function mix(a, b, t) {
  t = Math.round(t * 50) / 50;
  if (t <= 0) return a;
  const k = a + b + t; let v = _mix.get(k);
  if (v) return v;
  const A = hex2rgb(a), B = hex2rgb(b);
  v = rgb2hex(...A.map((x, i) => Math.round(x + (B[i] - x) * t)));
  if (_mix.size > 8000) _mix.clear();
  _mix.set(k, v); return v;
}
const lt = (c, t) => mix(c, '#ffffff', t);
const dk = (c, t) => mix(c, '#1a0f24', t);
function hsl(h, s, l) {
  h = ((h % 360) + 360) % 360; s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return rgb2hex(Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255));
}
const rgba = (hex, a) => { const [r, g, b] = hex2rgb(hex); return `rgba(${r},${g},${b},${a})`; };

let SEASON = 'summer', RAIN = 0, RAINBOW = 0; // weather: RAIN / RAINBOW fade 0..1
let NIGHT = 0; // 0 = day, 1 = night
// Render passes: 'all' draws everything; 'bg' only the static parts (into an island's cached layer); 'fg' only what moves
let PASS = 'all';
const BG = () => PASS !== 'fg', FG = () => PASS !== 'bg';
const T = (c) => mix(c, '#2b2858', NIGHT * 0.3); // night-time interior tint

// ───────────────────────── canvas ─────────────────────────
const cv = document.getElementById('scene');
let ctx = cv.getContext('2d');             // swapped for an offscreen context while a cached layer is drawn
let W = 0, H = 0, DPR = 1;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = innerWidth; H = innerHeight;
  cv.width = W * DPR; cv.height = H * DPR;
  cv.style.width = W + 'px'; cv.style.height = H + 'px';
}
addEventListener('resize', resize); resize();

// ───────────────────────── isometry ─────────────────────────
const P = (x, y, z = 0) => [(x - y) * TW / 2, (x + y) * TH / 2 - z];
function path(pts) { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath(); }
function poly(pts, fill, stroke, lw = 1) { path(pts); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); } }
const OUT = 'rgba(70,40,50,.28)';
function box(x, y, z, w, d, h, c) {
  if (typeof c === 'string') c = { top: lt(c, 0.14), py: c, px: dk(c, 0.16) };
  poly([P(x, y + d, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x, y + d, z + h)], T(c.py), OUT, 0.7);
  poly([P(x + w, y, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x + w, y, z + h)], T(c.px), OUT, 0.7);
  poly([P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)], T(c.top), OUT, 0.7);
}
// Planes: draw straight onto a wall / the floor. u = px along the wall, v = height (up is positive).
function planeX(x0, yRef) { const [ox, oy] = P(x0, yRef); ctx.transform(1, -0.5, 0, -1, ox, oy); } // left wall, u = (yRef-y)*16
function planeY(y0, xRef) { const [ox, oy] = P(xRef, y0); ctx.transform(1, 0.5, 0, -1, ox, oy); }  // right wall, u = (x-xRef)*16
function planeF() { ctx.transform(TW / 2, TH / 2, -TW / 2, TH / 2, 0, 0); }                          // floor in tile units
function ptext(str, u, v, font, color, align = 'left') {
  ctx.save(); ctx.translate(u, v); ctx.scale(1, -1);
  ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.fillText(str, 0, 0); ctx.restore();
}
function rrect(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); }
const _glow = new Map();
function glowSprite(color) {                                           // radial falloff of one colour, drawn once
  let c = _glow.get(color);
  if (!c) {
    c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, rgba(color, 1)); gr.addColorStop(1, rgba(color, 0));
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128); _glow.set(color, c);
  }
  return c;
}
function glow(x, y, r, color, a) {
  if (a <= 0.01) return;
  const k = ctx.globalAlpha; ctx.globalAlpha = k * Math.min(1, a);
  ctx.drawImage(glowSprite(color), x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = k;
}
function star4(x, y, r, color, a = 1) {
  ctx.fillStyle = rgba(color, a); ctx.beginPath();
  ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r); ctx.fill();
}

// ───────────────────────── obloha a krajina ─────────────────────────
const SKY = [
  [0, '#0b1030', '#26215a', '#4a3b7a'], [4.5, '#141645', '#3b3270', '#7b5491'], [6.3, '#4f5fa8', '#e39ab0', '#ffd1a1'],
  [8, '#7fb7ff', '#b9dcff', '#ffe9d6'], [16.5, '#78aef5', '#bcd9ff', '#ffe6cc'], [18.6, '#5a5fae', '#f19aa8', '#ffc38a'],
  [20.2, '#24245e', '#5a3f84', '#b06a8f'], [22, '#0e1338', '#2a2462', '#4f3e7f'], [24, '#0b1030', '#26215a', '#4a3b7a'],
];
function skyAt(h) {
  for (let i = 0; i < SKY.length - 1; i++) {
    const a = SKY[i], b = SKY[i + 1];
    if (h >= a[0] && h <= b[0]) { const t = (h - a[0]) / (b[0] - a[0]); return [1, 2, 3].map((k) => mix(a[k], b[k], t)); }
  }
  return SKY[0].slice(1);
}
function nightAt(h) {
  if (h >= 21 || h < 4.5) return 1;
  if (h < 7.5) return 1 - (h - 4.5) / 3;
  if (h < 17.5) return 0;
  return (h - 17.5) / 3.5;
}
const bgR = rng(7);
const STARS = Array.from({ length: 170 }, () => ({ x: bgR(), y: bgR() * 0.75, r: 0.4 + bgR() * 1.3, p: bgR() * TAU }));
const CLOUDS = Array.from({ length: 7 }, (_, i) => ({ x: bgR(), y: 0.08 + bgR() * 0.4, s: 0.6 + bgR() * 0.9, v: 0.004 + bgR() * 0.006, k: i }));
const FLIES = Array.from({ length: 46 }, () => ({ x: bgR(), y: 0.35 + bgR() * 0.65, p: bgR() * TAU, q: bgR() * TAU }));
const MINI = Array.from({ length: 5 }, () => ({ x: bgR(), y: 0.15 + bgR() * 0.35, s: 0.25 + bgR() * 0.3, p: bgR() * TAU }));

let HOUR = 12, SKYC = skyAt(12);
// Weather changes every 15 minutes; roughly one slot in six is rainy (snowy in winter), a rainbow follows the rain.
function weatherTarget() {
  const q = params.get('weather'); if (q) return q;
  const slot = Math.floor(Date.now() / 9e5), wet = (k) => hash('wx' + k) % 6 === 0;
  if (wet(slot)) return SEASON === 'winter' ? 'snow' : 'rain';
  if (wet(slot - 1) && Date.now() % 9e5 < 3e5 && SEASON !== 'winter' && NIGHT < 0.5) return 'rainbow';
  return 'clear';
}
const PRECIP = [];
function drawWeather(t, dt) {
  const wx = weatherTarget(), wet = wx === 'rain' || wx === 'snow';
  RAIN += ((wet ? 1 : 0) - RAIN) * Math.min(1, dt * 0.5);
  RAINBOW += ((wx === 'rainbow' ? 1 : 0) - RAINBOW) * Math.min(1, dt * 0.4);
  // what falls: rain / snow while wet, plus the season's own drift
  const kind = wx === 'snow' || (SEASON === 'winter' && !wet) ? 'snow' : wet ? 'rain' : SEASON === 'spring' ? 'petal' : SEASON === 'autumn' ? 'leaf' : '';
  const rate = kind === 'rain' ? 140 * RAIN : kind === 'snow' ? (wet ? 50 * RAIN : 0) + 9 : kind ? 2.2 : 0;
  for (let k = 0; k < rate * dt * (W / 1400); k++) PRECIP.push({ kind, x: Math.random() * (W + 200) - 100, y: -20, vx: kind === 'rain' ? -60 : (Math.random() - 0.5) * 30, vy: kind === 'rain' ? 620 + Math.random() * 200 : kind === 'snow' ? 30 + Math.random() * 35 : 40 + Math.random() * 30, s: 0.6 + Math.random(), ph: Math.random() * TAU, c: kind === 'leaf' ? ['#e39a3c', '#d9703a', '#f0c040'][Math.floor(Math.random() * 3)] : '#ffb7cf' });
  if (PRECIP.length > 1500) PRECIP.splice(0, PRECIP.length - 1500);
  for (let i = PRECIP.length - 1; i >= 0; i--) {
    const q = PRECIP[i];
    q.x += (q.vx + (q.kind !== 'rain' ? Math.sin(t * 1.5 + q.ph) * 25 : 0)) * dt; q.y += q.vy * dt;
    if (q.y > H + 20) { PRECIP.splice(i, 1); continue; }
    if (q.kind === 'rain') { ctx.strokeStyle = 'rgba(200,215,255,.45)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x - 1.5, q.y - 13 * q.s); ctx.stroke(); }
    else if (q.kind === 'snow') { ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.beginPath(); ctx.arc(q.x, q.y, 1.4 * q.s + 0.6, 0, TAU); ctx.fill(); }
    else { ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(t * 2 + q.ph); ctx.fillStyle = q.c; ctx.beginPath(); ctx.ellipse(0, 0, 3.4 * q.s, 1.8 * q.s, 0, 0, TAU); ctx.fill(); ctx.restore(); }
  }
}
// birds crossing the sky now and then during the day
function drawSkyBirds(t) {
  if (NIGHT > 0.6) return;
  const cyc = 38, k = (t % cyc) / cyc; if (k > 0.45) return;
  const x0 = -60 + (k / 0.45) * (W + 120), y0 = H * 0.2 + Math.sin(Math.floor(t / cyc)) * H * 0.08;
  ctx.strokeStyle = `rgba(60,50,80,${0.55 * (1 - NIGHT)})`; ctx.lineWidth = 1.5;
  for (const [dx, dy] of [[0, 0], [-16, 8], [-30, -4], [-44, 10]]) { const f = Math.sin(t * 9 + dx) * 3; const x = x0 + dx, y = y0 + dy; ctx.beginPath(); ctx.moveTo(x - 6, y - f); ctx.quadraticCurveTo(x - 3, y - 3, x, y); ctx.quadraticCurveTo(x + 3, y - 3, x + 6, y - f); ctx.stroke(); }
}

const skyCache = { key: '', back: null, hills: null };
function layerCanvas(c) { c = c || document.createElement('canvas'); c.width = Math.ceil(W * DPR); c.height = Math.ceil(H * DPR); const g = c.getContext('2d'); g.setTransform(DPR, 0, 0, DPR, 0, 0); return [c, g]; }
function drawSky(t) {
  // the static parts (gradient, sun or moon, hills) change only with the hour – drawn into two cached layers
  // without a rainbow nothing moving overlaps the hills, so they go into the same layer (one full-screen blit, not two)
  const split = RAINBOW > 0.01, key = [W, H, DPR, Math.round(HOUR * 30), Math.round(RAIN * 20), split].join();
  if (skyCache.key !== key) {
    skyCache.key = key;
    const main = ctx;
    let g; [skyCache.back, g] = layerCanvas(skyCache.back); ctx = g; drawSkyBack(); if (!split) drawHills();
    if (split) { [skyCache.hills, g] = layerCanvas(skyCache.hills); ctx = g; drawHills(); }
    ctx = main;
  }
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(skyCache.back, 0, 0); ctx.restore();
  // stars twinkle: grouped by brightness so they take a handful of fills instead of 170
  if (NIGHT > 0.03) {
    const B = 6, groups = Array.from({ length: B }, () => []);
    for (const s of STARS) { const k = 0.45 + 0.55 * Math.sin(t * 1.3 + s.p); if (NIGHT * k > 0.03) groups[Math.min(B - 1, Math.floor(k * B))].push(s); }
    groups.forEach((list, i) => {
      if (!list.length) return;
      ctx.fillStyle = `rgba(255,250,235,${(NIGHT * (i + 0.5) / B).toFixed(3)})`; ctx.beginPath();
      for (const s of list) { ctx.moveTo(s.x * W + s.r, s.y * H); ctx.arc(s.x * W, s.y * H, s.r, 0, TAU); }
      ctx.fill();
    });
  }
  drawSkyLive(t);
  if (split) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(skyCache.hills, 0, 0); ctx.restore(); }
  // fireflies
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = 'rgb(255,250,200)';
  for (const f of FLIES) {
    const x = (f.x + Math.sin(t * 0.13 + f.p) * 0.03) * W, y = (f.y + Math.cos(t * 0.17 + f.q) * 0.03) * H;
    const a = (0.12 + 0.6 * NIGHT) * (0.5 + 0.5 * Math.sin(t * 2.4 + f.p * 3));
    glow(x, y, 9, '#fff2a0', a * 0.8);
    ctx.globalAlpha = a; ctx.fillRect(x - 1, y - 1, 2, 2); ctx.globalAlpha = 1;
  }
  ctx.globalCompositeOperation = 'source-over';
}
function drawSkyBack() {
  const [c0, c1, c2] = SKYC;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, c0); g.addColorStop(0.55, c1); g.addColorStop(1, c2);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // sun / moon along an arc
  const night = HOUR >= 18 || HOUR < 6;
  const p = night ? ((HOUR + 6) % 24) / 12 : (HOUR - 6) / 12;
  const bx = W * (0.08 + 0.84 * p), by = H * (0.62 - Math.sin(p * Math.PI) * 0.5);
  if (night) {
    glow(bx, by, 120, '#cfd8ff', 0.25 * NIGHT + 0.05);
    ctx.fillStyle = '#fff6dc'; ctx.beginPath(); ctx.arc(bx, by, 26, 0, TAU); ctx.fill();
    ctx.fillStyle = c0; ctx.beginPath(); ctx.arc(bx + 11, by - 7, 23, 0, TAU); ctx.fill();
  } else {
    glow(bx, by, 170, '#fff0b8', 0.55);
    ctx.fillStyle = '#fff3c4'; ctx.beginPath(); ctx.arc(bx, by, 30, 0, TAU); ctx.fill();
  }
}
function drawSkyLive(t) {
  const [c0, c1] = SKYC;
  // distant mini islands
  for (const m of MINI) {
    const x = m.x * W, y = m.y * H + Math.sin(t * 0.5 + m.p) * 6, s = m.s;
    ctx.fillStyle = rgba(mix(c1, '#3a2c5a', 0.45), 0.55);
    ctx.beginPath(); ctx.ellipse(x, y, 60 * s, 14 * s, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x - 58 * s, y); ctx.quadraticCurveTo(x, y + 110 * s, x + 58 * s, y); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x - 14 * s, y - 16 * s, 16 * s, 20 * s, 0, 0, TAU); ctx.fill();
  }
  // clouds
  const cc = mix('#ffffff', '#8c7fb8', NIGHT * 0.7);
  for (const c of CLOUDS) {
    const x = (((c.x + t * c.v * 0.1) % 1.3) - 0.15) * W, y = c.y * H, s = c.s;
    ctx.fillStyle = rgba(cc, 0.55 - NIGHT * 0.25);
    for (const [dx, dy, r] of [[0, 0, 34], [32, -12, 28], [60, 2, 30], [-30, 6, 24], [86, 10, 20]]) {
      ctx.beginPath(); ctx.arc(x + dx * s, y + dy * s, r * s, 0, TAU); ctx.fill();
    }
  }
  // rainbow after the rain
  if (RAINBOW > 0.01) {
    ctx.lineWidth = 9;
    ['#ff6b6b', '#ffa94d', '#ffe066', '#8ce99a', '#74c0fc', '#9775fa'].forEach((c, i) => { ctx.strokeStyle = rgba(c, 0.22 * RAINBOW); ctx.beginPath(); ctx.arc(W * 0.62, H * 0.98, H * 0.62 - i * 9, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke(); });
  }
  drawSkyBirds(t);
}
function drawHills() {
  const hills = [
    [0.78, 0.07, mix('#a9c7e8', '#3b3470', NIGHT), 0.9],
    [0.86, 0.06, mix('#8fbf8a', '#2f2a5e', NIGHT), 1.7],
    [0.94, 0.05, mix('#6fae6e', '#241f4d', NIGHT), 2.6],
  ];
  for (const [base, amp, col, f] of hills) {
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, H);
    for (let x = 0; x <= W + 20; x += 20) ctx.lineTo(x, H * base - Math.sin(x / W * TAU * f + f * 3) * H * amp - Math.sin(x / W * 17 + f) * 6);
    ctx.lineTo(W, H); ctx.fill();
  }
  if (RAIN > 0.01) { ctx.fillStyle = `rgba(80,90,115,${0.28 * RAIN})`; ctx.fillRect(0, 0, W, H); } // overcast
}

// ───────────────────────── stations in the room ─────────────────────────
// face: 1 = looks up-right (towards the right wall), -1 = up-left (towards the left wall)
const ST = {
  coding: { x: 2.2, y: 5.3, face: -1, pose: 'type', sit: 26 },
  reading: { x: 1.75, y: 1.8, face: -1, pose: 'book', glasses: 1 },
  searching: { x: 1.8, y: 2.2, face: -1, pose: 'magnify', glasses: 1 },
  research: { x: 3.35, y: 2.2, face: 1, pose: 'telescope', glasses: 1 },
  globe: { x: 2.5, y: 2.1, face: 1, pose: 'magnify', glasses: 1 },
  bash: { x: 2.25, y: 8.5, face: -1, pose: 'type', sit: 21 },
  viewing: { x: 10.75, y: 3.2, face: 1, pose: 'magnify', glasses: 1 },
  planning: { x: 6.4, y: 1.6, face: 1, pose: 'chalk' },
  magic: { x: 8.4, y: 1.9, face: 1, pose: 'wand' },
  mail: { x: 3.7, y: 1.5, face: 1, pose: 'letter' },
  summon: { x: 5.0, y: 4.75, face: 1, pose: 'wand' },
  asking: { x: 6.6, y: 9.9, face: 1, pose: 'wave' },
  lounge: { x: 8.5, y: 10.35, face: -1, pose: 'book', sit: 19 },
  celebrate: { x: 5.5, y: 6.9, face: 1, pose: 'cheer' },
  sleep: { x: 10.87, y: 8.25, face: 1, pose: 'walk', bed: 1 },
  wake: { x: 9.65, y: 7.9, face: -1, pose: 'stretch' },
  thinking: { x: 5.3, y: 6.9, face: 1, pose: 'chin' },
  compact: { x: 5, y: 5.6, face: 1, pose: 'broom', wander: 1 },
  arrive: { x: 5.3, y: 7.1, face: 1, pose: 'wave' },
  leave: { x: 7.0, y: 11.7, face: 1, pose: 'wave' },
};
function stationFor(a, sub) {
  if (a === 'idle') return ST.sleep;
  if (a === 'research' && (sub === 'fetch' || sub === 'net')) return ST.globe;
  if (a === 'magic' && sub === 'mail') return ST.mail;
  return ST[a] || ST.thinking;
}

const ACT_INFO = {
  coding: ['✏️', 'Coding', 'Edit · Write · NotebookEdit – for .md files it writes docs 🪶'],
  reading: ['📖', 'Reading files', 'Read · LSP'],
  viewing: ['🖼️', 'Looking at images & PDFs', 'Read of an image or PDF – at the easel'],
  searching: ['🔎', 'Searching the code', 'Grep · Glob · ToolSearch'],
  research: ['🔭', 'Web research', 'WebSearch (telescope) · WebFetch and curl (globe)'],
  bash: ['💻', 'Working in the terminal', 'Bash – the retro terminal shows the command and its output: tests 🧪, git 🌿, push 🛫 (a paper plane flies out), deploy 🚀 (rocket), database 🗄️, lint ✨, build ⚙️, scripts ▶️, background jobs ⏳'],
  planning: ['📋', 'Planning on the chalkboard', 'TodoWrite · Task* · plan mode'],
  magic: ['🔮', 'Magic through the portal', 'MCP tools · Skill · SendMessage (dove)'],
  summon: ['🐣', 'Little Claudes', 'Task / Agent – every subagent is a little Claude that runs off to do its own job'],
  asking: ['🔔', 'Waiting for you', 'AskUserQuestion · permissions · plan approval'],
  thinking: ['💭', 'Thinking', 'between steps and after your message (a dove brings the letter)'],
  sleep: ['💤', 'Sleeping', 'Stop – a quick celebration 🎉, then into bed and the lights go out'],
  bug: ['🐛', 'Bug', 'when a tool fails, a bug crawls around its feet'],
  details: ['🫙', 'Room details', 'the jar on the bookshelf = context window used (empties on compaction) · papers on the desk = uncommitted changes (a commit ties them up, a push flies them away) · trophies on the shelf = project milestones · the room gets cosier the longer you work on a project · hover the timeline to see what happened, click it to replay'],
  world: ['🌦️', 'The world', 'island theme by project · real seasons and weather · the cat and the plant live their own lives · bridges link islands of one project'],
  compact: ['🧹', 'Tidying memory', 'PreCompact – context compaction'],
  arrive: ['👋', 'Arrival', 'SessionStart – a new island, Claude waits in the armchair with a book'],
  leave: ['🌙', 'Leaving', 'SessionEnd / closed terminal – the island fades away'],
};

// ───────────────────────── room (visual state) ─────────────────────────
const GLYPHS = ['{ }', '</>', '=>', '( )', ';', '#', 'fn', '01', '[ ]', '::', '&&', '++', 'λ', '✓'];

function makeRock(rand) {
  const L = P(-M, N + M, -16), R = P(N + M, -M, -16), B = P(N + M, N + M, -16);
  const tip = [(rand() - 0.5) * 26, B[1] + 125 + rand() * 30];
  const side = (S) => Array.from({ length: 8 }, (_, i) => {
    const s = (i + 1) / 9;
    return [lerp(S[0], tip[0], Math.pow(s, 0.8)) + (rand() - 0.5) * 12, lerp(S[1], tip[1], Math.pow(s, 1.2)) + (rand() - 0.5) * 10];
  });
  const crystals = Array.from({ length: 3 }, () => [(rand() - 0.5) * 150, B[1] + 18 + rand() * 50, rand() < 0.5 ? '#b69cff' : '#7fe3e0', 4 + rand() * 4]);
  const roots = Array.from({ length: 6 }, () => [(rand() - 0.5) * 220, 20 + rand() * 40, rand()]);
  return { L, R, B, tip, left: side(L), right: side(R), crystals, roots };
}

// Island themes, picked from the project name (the same project always gets the same theme)
const THEMES = {
  meadow: { name: 'Meadow cottage', grass: ['#93d56c', '#7cc65a', '#6bb34d'], wall: 'paper' },
  forest: { name: 'Forest cottage', grass: ['#79b85c', '#5f9e48', '#528c3e'], wall: 'planks', walls: ['#e2c9a2', '#d4b88e', '#8a6a48'] },
  sea: { name: 'Sea lighthouse', grass: ['#f2dcaa', '#8fd3f0', '#6fc0e6'], wall: 'shiplap', walls: ['#f1f7fc', '#e2eef8', '#5b8fc7'], side: ['#d9b77a', '#c49a5c'] },
  winter: { name: 'Winter cabin', grass: ['#f4f8ff', '#e3ecf8', '#d2deef'], wall: 'logs', walls: ['#c39263', '#b07f52', '#6e4a30'] },
  tree: { name: 'Tree library', grass: ['#86c862', '#6cb34f', '#5ca344'], wall: 'vines', walls: ['#d5e8bf', '#c5dcaa', '#6d5a3a'] },
};
const THEME_KEYS = Object.keys(THEMES);
function themeFor(project) { const q = params.get('theme'); return THEMES[q] ? q : THEME_KEYS[hash('theme:' + project) % THEME_KEYS.length]; }

// Season from the real date (or ?season=winter|spring|summer|autumn)
function seasonNow() { const q = params.get('season'); if (q) return q; const m = new Date().getMonth(); return m === 11 || m < 2 ? 'winter' : m < 5 ? 'spring' : m < 8 ? 'summer' : 'autumn'; }

function createRoom(s) {
  const h = hash(s.key + s.project);
  const rand = rng(h);
  const hue = (h % 360);
  const books = [];
  for (let shelf = 0; shelf < 4; shelf++) {
    let u = 2;
    while (u < 35) { const w = 2.5 + rand() * 2.5; books.push({ shelf, u, w, h: 13 + rand() * 7, c: hsl(rand() * 360, 45 + rand() * 25, 55 + rand() * 15), lean: rand() < 0.1 }); u += w + 0.4; }
  }
  const theme = themeFor(s.project);
  const flowers = Array.from({ length: 26 }, () => {
    const front = rand() < 0.5;
    return { kind: theme === 'sea' ? (rand() < 0.5 ? 'shell' : rand() < 0.5 ? 'star' : 'tuft') : theme === 'forest' && rand() < 0.35 ? 'shroom' : '', x: front ? -M + rand() * (N + 2 * M) : N + 0.1 + rand() * (M - 0.2), y: front ? N + 0.1 + rand() * (M - 0.2) : -M + rand() * (N + 2 * M), c: ['#ff9cc2', '#ffe17a', '#ffffff', '#c7a6ff', '#ff8f7a'][Math.floor(rand() * 5)], tuft: rand() < 0.45 };
  });
  const st = ST.arrive;
  return {
    key: s.key, h, rand, hue,
    theme, T: THEMES[theme],
    cat: { x: 4.3, y: 8.0, z: 0, mode: 'sleep', until: performance.now() + 15000 + rand() * 20000, face: 1, tx: 4.3, ty: 8.0 },
    pal: {
      wallL: THEMES[theme].walls ? THEMES[theme].walls[0] : hsl(hue, 52, 87), wallR: THEMES[theme].walls ? THEMES[theme].walls[1] : hsl(hue, 42, 80), trim: THEMES[theme].walls ? THEMES[theme].walls[2] : hsl(hue, 35, 62), rug: hsl(hue + 160, 50, 72), rug2: hsl(hue + 160, 45, 58),
      chair: hsl(hue + 200, 45, 62), arm: hsl(hue + 330, 55, 66),
    },
    books, flowers, rock: makeRock(rand),
    codeW: Array.from({ length: 16 }, () => [4 + rand() * 14, rand() * 6, hsl(rand() * 360, 70, 72)]),
    x: st.x, y: st.y, face: 1, walking: false, vact: 'arrive', vsince: 0,
    seq: -1, recvAt: 0, born: performance.now(), particles: [], bird: null, emitAcc: {}, letterUntil: 0,
    dark: 0, kids: new Map(), flyers: [], bug: null, lastErr: 0, sitZ: 0, wakeUntil: 0, glassAt: 0, prevVact: '', wasInBed: false,
    wanderAt: 0, tx: st.x, ty: st.y, phase: rand() * TAU, data: s, endRecv: 0, focusHit: null,
  };
}

// ───────────────────────── particles ─────────────────────────
function emit(r, p) { if (r.particles.length < 180) r.particles.push(Object.assign({ age: 0, vx: 0, vy: -10, life: 1.5, size: 6, a: 1 }, p)); }
function every(r, key, dt, interval) { r.emitAcc[key] = (r.emitAcc[key] || 0) + dt; if (r.emitAcc[key] >= interval) { r.emitAcc[key] = 0; return true; } return false; }
function drawParticles(r, dt) {
  const ps = r.particles;
  for (let i = ps.length - 1; i >= 0; i--) {
    const p = ps[i];
    p.age += dt;
    if (p.age >= p.life) { ps.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.grav) p.vy += p.grav * dt;
    const k = p.age / p.life, a = p.a * (k < 0.15 ? k / 0.15 : 1 - Math.pow((k - 0.15) / 0.85, 2));
    if (p.type === 'text') {
      ctx.font = `600 ${p.size}px Fredoka, sans-serif`; ctx.textAlign = 'center';
      ctx.fillStyle = rgba(p.color, a); ctx.fillText(p.text, p.x + Math.sin(p.age * 3 + p.size) * 3, p.y);
    } else if (p.type === 'puff') {
      ctx.fillStyle = rgba(p.color, a * 0.6); ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.6 + k * 1.2), 0, TAU); ctx.fill();
    } else if (p.type === 'spark') {
      ctx.globalCompositeOperation = 'lighter';
      glow(p.x, p.y, p.size * 2.4, p.color, a * 0.5); star4(p.x, p.y, p.size * (1 - k * 0.5), p.color, a);
      ctx.globalCompositeOperation = 'source-over';
    } else if (p.type === 'bubble') {
      ctx.strokeStyle = rgba(p.color, a); ctx.lineWidth = 0.9; ctx.beginPath(); ctx.arc(p.x + Math.sin(p.age * 6) * 1.5, p.y, p.size, 0, TAU); ctx.stroke();
    } else if (p.type === 'paper') {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.age * 3 + p.size); ctx.fillStyle = rgba(p.color || '#fffaf0', a); ctx.fillRect(-3, -2, 6, 4); ctx.restore();
    }
  }
}

// ───────────────────────── character ─────────────────────────
function handPos(pose, t, walking) {
  const sw = walking ? Math.sin(t * 11) * 3 : 0;
  switch (pose) {
    case 'type': return [[12, -19 - Math.max(0, Math.sin(t * 17)) * 2.5], [8, -19 - Math.max(0, Math.sin(t * 17 + 2)) * 2.5]];
    case 'book': return [[13, -20], [7, -20]];
    case 'letter': return [[12, -21], [6, -21]];
    case 'magnify': return [[13 + Math.cos(t * 2) * 2.5, -28 + Math.sin(t * 2.6) * 2], [-6, -14]];
    case 'telescope': return [[10, -35], [7, -27]];
    case 'chalk': return [[14 + Math.sin(t * 3.1) * 4, -39 + Math.sin(t * 6.3) * 3], [-6, -14]];
    case 'wand': return [[13, -33 + Math.sin(t * 3) * 2], [-7, -16]];
    case 'wave': return [[13 + Math.sin(t * 9) * 3, -47], [-6, -14]];
    case 'tea': { const sip = t % 7 < 1.2; return [[sip ? 8 : 10, sip ? -29 : -18], [5, -16]]; }
    case 'chin': return [[8, -29], [-5, -16]];
    case 'broom': return [[9, -17], [3, -24]];
    default: return [[7 + sw, -13], [-6 - sw, -13]];
  }
}

// ───── Claude exactly as in the Claude Code terminal ─────
//    ▐▛███▜▌      one glyph = 2×2 pixels, a pixel is 1:2 (wide:tall) like in a terminal
//   ▝▜█████▛▘
//     ▘▘ ▝▝
// 18 × 5 grid: body x3–14 (rows 0–3), eyes x5 and x12 in row 1, arms x1–2 and x15–16 in row 2, legs x4, x6, x11, x13.
const PW = 2.5, PH = 5, DEPTH = 2.2;
const CLAWD_BODY = [[3, 0, 12, 1], [3, 1, 2, 1], [6, 1, 6, 1], [13, 1, 2, 1], [3, 2, 12, 2]];
const CLAWD_EYES = [[5, 1], [12, 1]];
const CLAWD_LEGS = [4, 6, 11, 13];
const TIERS = {
  haiku: { lvl: 1, name: 'Haiku', size: 0.82, col: '#E38A69', aura: 0 },
  sonnet: { lvl: 2, name: 'Sonnet', size: 1.0, col: '#D97757', aura: 0 },
  opus: { lvl: 3, name: 'Opus', size: 1.14, col: '#D4693F', aura: 0.35 },
  fable: { lvl: 4, name: 'Fable', size: 1.28, col: '#E0592C', aura: 0.6 },
};
TIERS.mythos = { ...TIERS.fable, name: 'Mythos' };
const tierOf = (model) => TIERS[model && model.family] || TIERS.sonnet;
// Reasoning effort → number of bars and colour
const EFFORTS = { low: [1, '#8fd16b'], medium: [2, '#ffd36b'], high: [3, '#ff9a4a'], xhigh: [4, '#ff5a6a'], max: [5, '#c77dff'] };
function drawEffortGauge(x, y, effort, t, thinking) {
  const e = EFFORTS[effort];
  if (!e) return;
  const [lvl, c] = e;
  ctx.fillStyle = 'rgba(30,18,40,.72)'; rrect(x - 2, y - 19, 29, 21, 5); ctx.fill();
  ctx.strokeStyle = rgba(c, 0.7); ctx.lineWidth = 1; ctx.stroke();
  for (let i = 0; i < 5; i++) {
    const h = 4 + i * 3, on = i < lvl;
    const pulse = thinking && on ? 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 8 - i * 0.9)) : 1;
    ctx.fillStyle = on ? rgba(c, pulse) : 'rgba(255,255,255,.16)';
    ctx.fillRect(x + 1.5 + i * 5, y - 2 - h, 3.6, h);
  }
  if (lvl >= 4) { ctx.globalCompositeOperation = 'lighter'; glow(x + 12, y - 9, 22, c, thinking ? 0.5 : 0.25); ctx.globalCompositeOperation = 'source-over'; }
}
// height of the top of the head above the feet (unscaled) – for bubbles
const charTop = (K) => 5 * PH + (K.lvl === 1 ? 8 : K.lvl >= 4 ? 13 : 0);
const gx = (x) => (x - 9) * PW, gy = (y) => (y - 5) * PH;
function pxr(x, y, w, h, color, dx = 0, dy = 0, pad = 0) { ctx.fillStyle = color; ctx.fillRect(gx(x) + dx - pad, gy(y) + dy - pad, w * PW + 2 * pad, h * PH + 2 * pad); }

// Arms: [x, y, w, h] in the grid for the back (left) and front (right) arm, per activity.
function clawdArms(pose, t, walking) {
  const sw = walking ? (Math.sin(t * 11) > 0 ? 0.25 : -0.25) : 0;
  const B = [1, 2 + sw, 2, 1];
  switch (pose) {
    case 'type': { const a = Math.sin(t * 17) > 0 ? 0.35 : 0, b = Math.sin(t * 17 + 2) > 0 ? 0.35 : 0; return [[1, 2.4 + a, 2, 1], [15, 2.4 + b, 2, 1]]; }
    case 'wave': return [B, [15, -1.1 + (Math.sin(t * 9) > 0 ? 0.35 : 0), 1, 2]];
    case 'stretch': { return [[1.6, -1.6 + Math.sin(t * 2) * 0.2, 1, 2.2], [15.4, -1.6 + Math.sin(t * 2 + 1) * 0.2, 1, 2.2]]; }
    case 'scratch': return [B, [14.6, -0.9 + (Math.sin(t * 22) > 0 ? 0.25 : 0), 1, 2]];
    case 'cheer': { const u = Math.sin(t * 10) > 0 ? 0.4 : 0; return [[2, -1.2 + u, 1, 2], [15, -1.2 + (0.4 - u), 1, 2]]; }
    case 'magnify': return [B, [15, 1 + Math.sin(t * 2.6) * 0.25, 2, 1]];
    case 'telescope': return [B, [15, 0.2, 2, 1]];
    case 'chalk': return [B, [15 + (Math.sin(t * 3) > 0 ? 0.6 : 0), 0.2 + Math.sin(t * 6.3) * 0.3, 2, 1]];
    case 'wand': return [B, [15, 0.6 + Math.sin(t * 3) * 0.2, 2, 1]];
    case 'tea': return [B, [15, t % 7 < 1.2 ? 1 : 2, 2, 1]];
    case 'chin': return [B, [15, 1.4, 1.5, 1]];
    case 'book': case 'letter': return [[2, 2.6, 2, 1], [14, 2.6, 2, 1]];
    default: return [B, [15, 2 - sw, 2, 1]];
  }
}

function drawCape(t, walking, K) {
  const fl = Math.sin(t * (walking ? 9 : 2.4)) * (walking ? 2.5 : 1.2);
  ctx.fillStyle = T(K.lvl >= 4 ? '#2a0d1c' : '#2b2036');
  ctx.beginPath(); ctx.moveTo(gx(3.6), gy(1.2)); ctx.lineTo(gx(14.4), gy(1.2));
  ctx.lineTo(gx(16.3) + fl, gy(4.7)); ctx.lineTo(gx(1.7) - fl, gy(4.7)); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = T(K.lvl >= 4 ? '#ffbf4a' : '#e0643c'); ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(gx(16.3) + fl, gy(4.7)); ctx.lineTo(gx(1.7) - fl, gy(4.7)); ctx.stroke();
}

function drawClaude(o) {
  const { t, pose } = o, K = o.tier;
  const col = T(K.col), side = T(dk(K.col, 0.32)), top = T(lt(K.col, 0.28)), ink = '#1d1218';
  ctx.save();
  ctx.globalAlpha *= o.alpha;
  const hover = K.lvl >= 4 && !o.sit ? 6 + Math.sin(t * 2) * 2 : 0;
  if (!o.sit) { ctx.fillStyle = 'rgba(50,25,60,.24)'; ctx.beginPath(); ctx.ellipse(0, 0, 8 * PW - hover * 0.4, 4.2, 0, 0, TAU); ctx.fill(); }
  if (o.face < 0) ctx.scale(-1, 1);
  const bob = o.walking && !hover ? -Math.abs(Math.sin(t * 11)) * 2 : 0;
  const jump = (pose === 'cheer' ? -Math.abs(Math.sin(t * 8)) * 7 : 0) - (o.jolt || 0) * 9 + (pose === 'stretch' ? -1.5 : 0);
  ctx.translate(0, bob - hover + jump + (o.sit ? PH * 0.6 : 0));

  if (K.aura) {
    ctx.globalCompositeOperation = 'lighter';
    glow(0, gy(2), 30 + K.lvl * 5, K.lvl >= 4 ? '#ff8a3d' : '#ff5a2a', K.aura * (0.5 + 0.5 * NIGHT) * (0.4 + 0.15 * Math.sin(t * 3)));
    ctx.globalCompositeOperation = 'source-over';
  }
  if (K.lvl >= 3) drawCape(t, o.walking, K);

  const [ab, af] = clawdArms(pose, t, o.walking);
  // legs – pairs alternate while walking
  const legs = CLAWD_LEGS.map((x, i) => {
    let lift = 0;
    if (o.walking && !hover) lift = (i % 2 === 0) === (Math.sin(t * 11) > 0) ? 0.35 : 0;
    if (hover) lift = Math.sin(t * 3 + i) * 0.12;
    return [x, 4 - lift, 1, o.sit ? 0.5 : 1];
  });
  const parts = [...CLAWD_BODY, ...legs, ab, af];
  // 1) depth: a dark copy shifted back-up (voxel look)
  const seam = 0.22;                                                  // overlap cells → no hairline seams when zoomed
  for (const [x, y, w, h] of parts) pxr(x, y, w, h, side, DEPTH, -DEPTH, seam);
  // 2) front face
  for (const [x, y, w, h] of parts) pxr(x, y, w, h, col, 0, 0, seam);
  // 3) light top edges
  for (const [x, y, w] of [[3, 0, 12], [ab[0], ab[1], ab[2]], [af[0], af[1], af[2]]]) pxr(x, y, w, 0.16, top);
  // eyes (tall dark rectangles)
  const blink = o.sleep || (t + o.seed) % 4.2 < 0.12;
  for (const [ex, ey] of CLAWD_EYES) {
    if (K.lvl >= 4 && !o.sleep) {
      ctx.globalCompositeOperation = 'lighter'; glow(gx(ex + 0.5), gy(ey + 0.5), 10, '#ffb347', 0.8); ctx.globalCompositeOperation = 'source-over';
      pxr(ex, ey, 1, 1, '#fff2b0');
    } else if (blink) { pxr(ex, ey, 1, 1, col); pxr(ex, ey + 0.72, 1, 0.22, ink); }
    else { pxr(ex, ey, 1, 1, ink); pxr(ex + 0.55, ey + 0.1, 0.3, 0.18, 'rgba(255,255,255,.55)'); }
  }

  if (o.mouth === 'o') { pxr(8.4, 2.25, 1.2, 0.9, ink); pxr(8.6, 2.75, 0.8, 0.3, '#e0435a'); }
  // accessories per model
  if (K.lvl === 1) { // sprout and blush
    const sw = Math.sin(t * 2) * 0.15;
    pxr(8.75, -0.9, 0.5, 0.9, T('#4f9a3c'));
    pxr(7.4 + sw, -1.3, 1.4, 0.45, T('#7ccf5a')); pxr(9.2 + sw, -1.55, 1.4, 0.45, T('#7ccf5a'));
    pxr(3.4, 1.62, 1.2, 0.26, 'rgba(255,110,130,.55)'); pxr(13.4, 1.62, 1.2, 0.26, 'rgba(255,110,130,.55)');
  }
  if (K.lvl === 3 && !o.sleep) { // sunglasses
    pxr(4, 0.85, 10, 0.18, '#120c16');
    pxr(4.3, 0.85, 2.4, 0.95, '#120c16'); pxr(11.3, 0.85, 2.4, 0.95, '#120c16');
    pxr(4.7, 1.0, 0.6, 0.16, 'rgba(255,255,255,.75)'); pxr(11.7, 1.0, 0.6, 0.16, 'rgba(255,255,255,.75)');
  }
  if (K.lvl >= 4) { // flame crown + rune ring
    for (const [x, ph] of [[4.5, 0], [8.3, 1.3], [12.1, 2.4]]) {
      const h = (x === 8.3 ? 2.4 : 1.7) + Math.sin(t * 9 + ph) * 0.35;
      const fg = ctx.createLinearGradient(0, gy(0), 0, gy(-h));
      fg.addColorStop(0, '#ff4d1a'); fg.addColorStop(0.55, '#ffb347'); fg.addColorStop(1, '#fff3b0');
      pxr(x, -h, 1.4, h, fg); pxr(x + 0.35, -h - 0.35, 0.7, 0.35, '#fff3b0');
    }
    ctx.globalCompositeOperation = 'lighter';
    glow(0, gy(-1), 16, '#ffb347', 0.3);
    for (let k = 0; k < 6; k++) { const a = t * 1.4 + k * TAU / 6; star4(Math.cos(a) * 26, gy(2.5) + Math.sin(a) * 5, 1.7, '#ffd36b', 0.5 + 0.45 * Math.sin(a)); }
    ctx.globalCompositeOperation = 'source-over';
  }
  if (o.glasses && K.lvl <= 2) { // reading glasses
    const gk = o.glassK ?? 1, gdy = -(1 - ease(gk)) * 9;                // they slide down from the forehead
    ctx.save(); ctx.globalAlpha *= 0.3 + 0.7 * gk; ctx.translate(0, gdy);
    ctx.strokeStyle = '#6b3f1f'; ctx.lineWidth = 0.9;
    ctx.strokeRect(gx(4.6), gy(0.8), 1.8 * PW, 1.4 * PH); ctx.strokeRect(gx(11.6), gy(0.8), 1.8 * PW, 1.4 * PH);
    ctx.beginPath(); ctx.moveTo(gx(6.4), gy(1.3)); ctx.lineTo(gx(11.6), gy(1.3)); ctx.stroke();
    ctx.fillStyle = 'rgba(220,240,255,.25)'; ctx.fillRect(gx(4.6), gy(0.8), 1.8 * PW, 1.4 * PH); ctx.fillRect(gx(11.6), gy(0.8), 1.8 * PW, 1.4 * PH);
    ctx.restore();
  }

  // props in the front hand
  const hand = [gx(af[0] + af[2]), gy(af[1] + 0.5)];
  if (pose === 'broom') {
    const s = Math.sin(t * 6) * 3;
    ctx.strokeStyle = '#a0703c'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(hand[0] - 2, hand[1] - 8); ctx.lineTo(hand[0] + 8 + s, 0); ctx.stroke();
    ctx.fillStyle = '#e6c35c'; ctx.beginPath(); ctx.moveTo(hand[0] + 5 + s, -3); ctx.lineTo(hand[0] + 15 + s, 2); ctx.lineTo(hand[0] + 5 + s, 2); ctx.closePath(); ctx.fill();
  } else drawProp(pose, hand, t);
  if (pose === 'book') drawBook([0, gy(3)]);
  if (pose === 'letter') drawLetter([2, gy(3.2)]);
  ctx.restore();
}

function drawProp(pose, h, t) {
  const [x, y] = h;
  if (pose === 'magnify') {
    ctx.strokeStyle = '#7a4a24'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 4, y - 5); ctx.stroke();
    ctx.fillStyle = 'rgba(200,235,255,.55)'; ctx.strokeStyle = '#c8962e'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(x + 7, y - 9, 5, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.beginPath(); ctx.arc(x + 5.5, y - 10.5, 1.3, 0, TAU); ctx.fill();
  } else if (pose === 'chalk') {
    ctx.fillStyle = '#fffdf2'; ctx.fillRect(x + 1, y - 4, 2, 4);
  } else if (pose === 'wand') {
    ctx.strokeStyle = '#6b3f2a'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 7, y - 10); ctx.stroke();
    const tw = 2.5 + Math.sin(t * 8) * 0.8;
    ctx.globalCompositeOperation = 'lighter'; glow(x + 7, y - 10, 10, '#ffe38a', 0.7); ctx.globalCompositeOperation = 'source-over';
    star4(x + 7, y - 10, tw, '#fff6c4');
  } else if (pose === 'tea') {
    ctx.fillStyle = T('#fff3ec'); rrect(x - 1, y - 5, 6, 6, 1.5); ctx.fill();
    ctx.strokeStyle = T('#fff3ec'); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(x + 5.5, y - 2, 2, -1.2, 1.2); ctx.stroke();
    ctx.fillStyle = '#c0703a'; ctx.fillRect(x - 0.3, y - 4.5, 4.6, 1.2);
  } else if (pose === 'broom') {
    const s = Math.sin(t * 6) * 3;
    ctx.strokeStyle = '#a0703c'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-1, -31); ctx.lineTo(16 + s, -2); ctx.stroke();
    ctx.fillStyle = '#e6c35c'; ctx.beginPath(); ctx.moveTo(14 + s, -5); ctx.lineTo(24 + s, 1); ctx.lineTo(13 + s, 3); ctx.closePath(); ctx.fill();
  }
}
function drawBook([x, y]) {
  ctx.fillStyle = '#b5523b'; ctx.beginPath(); ctx.moveTo(x - 9, y - 4); ctx.lineTo(x - 2, y - 2); ctx.lineTo(x + 5, y - 5); ctx.lineTo(x + 5, y + 1); ctx.lineTo(x - 2, y + 4); ctx.lineTo(x - 9, y + 1); ctx.fill();
  ctx.fillStyle = '#fffaf0'; ctx.beginPath(); ctx.moveTo(x - 8, y - 5); ctx.lineTo(x - 2, y - 3); ctx.lineTo(x + 4, y - 6); ctx.lineTo(x + 4, y - 0.5); ctx.lineTo(x - 2, y + 2.5); ctx.lineTo(x - 8, y + 0.5); ctx.fill();
  ctx.strokeStyle = 'rgba(120,90,90,.5)'; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.moveTo(x - 2, y - 3); ctx.lineTo(x - 2, y + 2.5);
  for (let i = 0; i < 3; i++) { ctx.moveTo(x - 7, y - 3 + i * 1.6); ctx.lineTo(x - 3, y - 2 + i * 1.6); ctx.moveTo(x - 1, y - 2.5 + i * 1.6); ctx.lineTo(x + 3, y - 4 + i * 1.6); }
  ctx.stroke();
}
function drawLetter([x, y]) {
  ctx.fillStyle = '#fffaf0'; rrect(x - 7, y - 6, 12, 8, 1); ctx.fill();
  ctx.strokeStyle = 'rgba(150,110,110,.6)'; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.moveTo(x - 7, y - 6); ctx.lineTo(x - 1, y - 1.5); ctx.lineTo(x + 5, y - 6); ctx.stroke();
  ctx.fillStyle = '#e0435a'; ctx.beginPath(); ctx.arc(x - 1, y - 1.5, 1.6, 0, TAU); ctx.fill();
}

function drawBird(x, y, t, flip) {
  ctx.save(); ctx.translate(x, y); if (flip) ctx.scale(-1, 1);
  const f = Math.sin(t * 22);
  ctx.fillStyle = '#ffffff'; ctx.strokeStyle = 'rgba(120,110,140,.5)'; ctx.lineWidth = 0.7;
  ctx.beginPath(); ctx.ellipse(0, 0, 7, 4.2, -0.15, 0, TAU); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(6, -3, 3, 0, TAU); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#f4a340'; ctx.beginPath(); ctx.moveTo(8.6, -3.4); ctx.lineTo(11.5, -2.6); ctx.lineTo(8.6, -1.8); ctx.fill();
  ctx.fillStyle = '#3a2440'; ctx.fillRect(6.4, -4, 1, 1);
  ctx.fillStyle = '#f2f0ff'; ctx.beginPath(); ctx.moveTo(-2, -2); ctx.quadraticCurveTo(-6, -10 * f - 3, 3, -12 * f - 2); ctx.lineTo(3, -1); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(-12, -3); ctx.lineTo(-11, 2); ctx.fill();
  ctx.restore();
}

// ───────────────────────── drawing the room ─────────────────────────
function drawIsland(r, t) {
  if (!BG()) { if (r.theme === 'sea') seaBeam(t); return; }
  const { L, R, B, tip, left, right, crystals, roots } = r.rock;
  // soft glow behind the island
  const gg = ctx.createRadialGradient(0, 110, 30, 0, 110, 300);
  gg.addColorStop(0, `rgba(255,236,210,${0.1 + 0.12 * NIGHT})`); gg.addColorStop(1, 'rgba(255,236,210,0)');
  ctx.fillStyle = gg; ctx.fillRect(-320, -200, 640, 620);

  const rockPath = () => {
    ctx.beginPath(); ctx.moveTo(L[0], L[1]);
    for (const p of left) ctx.lineTo(p[0], p[1]);
    ctx.lineTo(tip[0], tip[1]);
    for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]);
    ctx.lineTo(R[0], R[1]); ctx.lineTo(B[0], B[1]); ctx.closePath();
  };
  // roots
  ctx.strokeStyle = T('#6d4b37'); ctx.lineCap = 'round';
  for (const [x, len, ph] of roots) {
    const y0 = B[1] - Math.abs(x) * 0.45 + 8;
    ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(x, y0); ctx.quadraticCurveTo(x + Math.sin(t * 0.8 + ph * 6) * 6, y0 + len * 0.6, x + 4 * (ph - 0.5), y0 + len); ctx.stroke();
  }
  rockPath();
  const g = ctx.createLinearGradient(0, L[1], 0, tip[1]);
  g.addColorStop(0, T('#a87652')); g.addColorStop(0.5, T('#7a5140')); g.addColorStop(1, T('#4a3340'));
  ctx.fillStyle = g; ctx.fill();
  ctx.save(); rockPath(); ctx.clip();
  ctx.fillStyle = 'rgba(30,10,40,.2)'; ctx.fillRect(tip[0] * 0.3, L[1], 260, 300);
  ctx.strokeStyle = 'rgba(50,25,30,.22)'; ctx.lineWidth = 2;
  for (let k = 0; k < 4; k++) { const y = L[1] + 30 + k * 26; ctx.beginPath(); ctx.moveTo(-200, y); ctx.quadraticCurveTo(0, y + 95, 200, y); ctx.stroke(); }
  for (const [x, y, c, s] of crystals) {
    ctx.globalCompositeOperation = 'lighter'; glow(x, y, s * 4, c, 0.25 + 0.35 * NIGHT); ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(x, y - s * 1.8); ctx.lineTo(x + s * 0.7, y); ctx.lineTo(x, y + s * 0.6); ctx.lineTo(x - s * 0.7, y); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.moveTo(x, y - s * 1.8); ctx.lineTo(x + s * 0.3, y - s * 0.2); ctx.lineTo(x, y); ctx.fill();
  }
  ctx.restore();

  // ground slab (theme + season)
  let [gTop, gA, gB] = r.T.grass;
  const season = SEASON, snowy = r.theme === 'winter' || (season === 'winter' && r.theme !== 'sea');
  if (snowy && r.theme !== 'winter') { gTop = mix(gTop, '#f4f8ff', 0.78); gA = '#eef3fb'; gB = '#dfe7f4'; }
  if (season === 'autumn' && !snowy && r.theme !== 'sea') { gTop = mix(gTop, '#d9a54a', 0.35); gA = mix(gA, '#c98f3a', 0.35); gB = mix(gB, '#b97f30', 0.35); }
  const [sA, sB] = r.T.side || ['#a06e48', '#80553a'];
  box(-M, -M, -16, N + 2 * M, N + 2 * M, 16, { top: gTop, py: sA, px: sB });
  drawBackDeco(r, t, snowy);
  ctx.fillStyle = T(gA);
  ctx.save(); planeY(N + M, -M); ctx.fillRect(0, -6, (N + 2 * M) * 16, 6);
  for (let u = 3; u < (N + 2 * M) * 16; u += 7) { ctx.beginPath(); ctx.arc(u, -6, 3.4, 0, TAU); ctx.fill(); }
  ctx.restore();
  ctx.fillStyle = T(gB);
  ctx.save(); planeX(N + M, N + M); ctx.fillRect(0, -6, (N + 2 * M) * 16, 6);
  for (let u = 3; u < (N + 2 * M) * 16; u += 7) { ctx.beginPath(); ctx.arc(u, -6, 3.4, 0, TAU); ctx.fill(); }
  if (snowy) { ctx.fillStyle = 'rgba(220,235,255,.9)'; for (let u = 9; u < (N + 2 * M) * 16; u += 23) { ctx.beginPath(); ctx.moveTo(u - 2, -9); ctx.lineTo(u + 2, -9); ctx.lineTo(u, -15 - (u % 5)); ctx.fill(); } } // icicles
  ctx.restore();
}

// Things behind the room: pines, a huge library tree, a lighthouse
function pine(x, y, h, snowy, t) {
  const [px, py] = P(x, y);
  ctx.fillStyle = T('#6d4b37'); ctx.fillRect(px - 3, py - 16, 6, 16);
  for (let k = 0; k < 4; k++) {
    const w = 26 - k * 5, y0 = py - 12 - k * (h - 20) / 4, y1 = y0 - (h - 20) / 3, sw = Math.sin(t * 0.8 + x) * k * 0.6;
    ctx.fillStyle = T(['#3f7a46', '#4a8a50', '#55995a', '#61a864'][k]); ctx.beginPath(); ctx.moveTo(px - w, y0); ctx.lineTo(px + w, y0); ctx.lineTo(px + sw, y1); ctx.fill();
    if (snowy) { ctx.fillStyle = 'rgba(245,250,255,.95)'; ctx.beginPath(); ctx.moveTo(px - w * 0.55 + sw * 0.5, y0 - (y0 - y1) * 0.45); ctx.lineTo(px + w * 0.55 + sw * 0.5, y0 - (y0 - y1) * 0.45); ctx.lineTo(px + sw, y1); ctx.fill(); }
  }
}
function drawBackDeco(r, t, snowy) {
  if (r.theme === 'forest' || r.theme === 'winter') {
    for (const [x, y, h] of [[-0.65, -0.65, 200], [-0.65, 3.4, 165], [3.6, -0.65, 175], [-0.65, 8.6, 150], [8.8, -0.65, 155]]) pine(x, y, h, snowy, t);
  }
  if (r.theme === 'tree') { // a huge old tree hugging the back corner, its canopy over the roof
    const [px, py] = P(-0.62, -0.62);
    const g = ctx.createLinearGradient(px - 40, 0, px + 40, 0); g.addColorStop(0, T('#5c4030')); g.addColorStop(0.5, T('#7d5a40')); g.addColorStop(1, T('#4d3526'));
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(px - 44, py); ctx.quadraticCurveTo(px - 24, py - 110, px - 30, py - 210); ctx.lineTo(px + 30, py - 210); ctx.quadraticCurveTo(px + 24, py - 110, px + 44, py); ctx.fill();
    ctx.strokeStyle = T('#5c4030'); ctx.lineWidth = 9; ctx.lineCap = 'round';
    for (const [dx, ex, ey] of [[-1, -120, -235], [1, 130, -228], [-1, -60, -262], [1, 70, -265]]) { ctx.beginPath(); ctx.moveTo(px + dx * 10, py - 190); ctx.quadraticCurveTo(px + ex * 0.4, py - 225, px + ex, py + ey + 210 - 210); ctx.stroke(); }
    ctx.lineCap = 'butt';
    const leaf = mix(SEASON === 'autumn' ? '#e39a3c' : '#5fae4f', '#2f3f5a', NIGHT * 0.35);
    for (const [dx, dy, rr, k] of [[-150, -230, 46, 0], [-95, -262, 56, 1], [-25, -282, 62, 2], [55, -270, 58, 1], [130, -238, 50, 0], [0, -238, 64, 2], [-70, -222, 48, 0], [90, -215, 44, 0]]) {
      ctx.fillStyle = T(k === 2 ? lt(leaf, 0.12) : k ? leaf : dk(leaf, 0.12)); ctx.beginPath(); ctx.arc(px + dx + Math.sin(t * 0.7 + dx) * 2, py + dy, rr, 0, TAU); ctx.fill();
      if (snowy) { ctx.fillStyle = 'rgba(245,250,255,.85)'; ctx.beginPath(); ctx.ellipse(px + dx, py + dy - rr * 0.62, rr * 0.7, rr * 0.3, 0, Math.PI, TAU); ctx.fill(); }
    }
    for (let k = 0; k < 9; k++) { const a = k * 2.3; ctx.fillStyle = T(['#ff8fab', '#ffd36b', '#fff3b0'][k % 3]); ctx.beginPath(); ctx.arc(px + Math.cos(a) * 130, py - 245 + Math.sin(a * 1.7) * 28, 3, 0, TAU); ctx.fill(); }
  }
  if (r.theme === 'sea') { // lighthouse on the right tip of the island
    const [px, py] = P(N + 0.42, -0.42);
    for (let k = 0; k < 6; k++) { const y0 = py - k * 26, w0 = 15 - k * 1.3, w1 = 15 - (k + 1) * 1.3; ctx.fillStyle = T(k % 2 ? '#e0435a' : '#fbf6ef'); ctx.beginPath(); ctx.moveTo(px - w0, y0); ctx.lineTo(px + w0, y0); ctx.lineTo(px + w1, y0 - 26); ctx.lineTo(px - w1, y0 - 26); ctx.fill(); }
    const ty = py - 156;
    ctx.fillStyle = T('#3a3550'); ctx.fillRect(px - 11, ty - 3, 22, 4);
    ctx.fillStyle = mix('#fff6c8', '#ffe08a', NIGHT); ctx.fillRect(px - 8, ty - 17, 16, 14);
    ctx.fillStyle = T('#e0435a'); ctx.beginPath(); ctx.moveTo(px - 11, ty - 17); ctx.lineTo(px + 11, ty - 17); ctx.lineTo(px, ty - 30); ctx.fill();
    if (FG()) seaBeam(t);
  }
}
function seaBeam(t) { // the lighthouse's rotating beam at night
  if (NIGHT <= 0.2) return;
  const [px, py] = P(N + 0.42, -0.42), ty = py - 156;
  ctx.globalCompositeOperation = 'lighter';
  const a = t * 0.9, len = 260, dir = Math.cos(a);
  ctx.fillStyle = `rgba(255,240,170,${0.16 * NIGHT * Math.abs(dir)})`;
  ctx.beginPath(); ctx.moveTo(px, ty - 10); ctx.lineTo(px + dir * len, ty - 10 - 26); ctx.lineTo(px + dir * len, ty - 10 + 26); ctx.fill();
  glow(px, ty - 10, 40, '#ffe9a0', 0.5 * NIGHT);
  ctx.globalCompositeOperation = 'source-over';
}

function floorBase(r) {
  poly([P(0, 0), P(N, 0), P(N, N), P(0, N)], T('#e3b583'), T('#b98653'), 1.2);
  ctx.save(); planeF();
  ctx.strokeStyle = rgba(T('#a8723f'), 0.45); ctx.lineWidth = 0.035;
  for (let y = 0.62; y < N; y += 0.62) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(N, y); ctx.stroke(); }
  for (let i = 0; i < 16; i++) { const y = Math.floor(i * 1.0) * 0.62, x = ((i * 3.7) % 9) + 0.5; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 0.62); ctx.stroke(); }
  // rug
  const [cx, cy] = RUG;
  ctx.fillStyle = T(r.pal.rug); ctx.beginPath(); ctx.arc(cx, cy, 2.3, 0, TAU); ctx.fill();
  ctx.strokeStyle = T(lt(r.pal.rug, 0.4)); ctx.lineWidth = 0.1; ctx.beginPath(); ctx.arc(cx, cy, 2.0, 0, TAU); ctx.stroke();
  ctx.strokeStyle = T(r.pal.rug2); ctx.lineWidth = 0.14; ctx.beginPath(); ctx.arc(cx, cy, 1.45, 0, TAU); ctx.stroke();
  ctx.fillStyle = T(lt(r.pal.rug, 0.3)); ctx.beginPath(); ctx.arc(cx, cy, 0.5, 0, TAU); ctx.fill();
  ctx.strokeStyle = T(lt(r.pal.rug, 0.35)); ctx.lineWidth = 0.05;
  for (let a = 0; a < TAU; a += TAU / 36) { ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * 2.3, cy + Math.sin(a) * 2.3); ctx.lineTo(cx + Math.cos(a) * 2.48, cy + Math.sin(a) * 2.48); ctx.stroke(); }
  // contact shadows under furniture (soft: three growing layers)
  ctx.fillStyle = 'rgba(70,35,40,.07)';
  for (const [x, y, w, d] of FOOTPRINTS) for (let k = 0; k < 3; k++) { const g = 0.06 + k * 0.09; ctx.fillRect(x - g + 0.12, y - g + 0.12, w + 2 * g, d + 2 * g); }
  if (livedLevel(r) >= 4) { // a striped runner by the door – the room is well lived-in
    ctx.fillStyle = T('#c9705f'); rrect(6.0, 10.45, 2.1, 1.05, 0.2); ctx.fill();
    ctx.fillStyle = T('#f3d9a8'); for (let k = 0; k < 4; k++) ctx.fillRect(6.25 + k * 0.48, 10.5, 0.16, 0.95);
    ctx.strokeStyle = T('#8c4a3e'); ctx.lineWidth = 0.05; rrect(6.0, 10.45, 2.1, 1.05, 0.2); ctx.stroke();
  }
  // sun / moon beam through the window, sliding with the real time of day
  const day = 1 - NIGHT, sun = clamp((HOUR - 6) / 12, 0, 1), shift = (0.5 - sun) * 3.2, len = 2.2 + Math.abs(0.5 - sun) * 3.5;
  const beamA = day > 0.2 ? 0.2 * day : 0.11 * NIGHT, beamC = day > 0.2 ? '255,226,160' : '170,190,255';
  if (r.dark < 0.9) {
    ctx.globalCompositeOperation = 'lighter';
    for (const [u0, u1] of [[2.45, 3.62], [3.74, 4.92]]) {
      const g = ctx.createLinearGradient(0, 0.2, 0, len); g.addColorStop(0, `rgba(${beamC},${beamA})`); g.addColorStop(1, `rgba(${beamC},0)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(u0, 0.15); ctx.lineTo(u1, 0.15); ctx.lineTo(u1 + shift, len); ctx.lineTo(u0 + shift, len); ctx.closePath(); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.restore();
}
function drawFloor(r, t, v) {
  if (BG()) floorBase(r);
  if (!FG()) return;
  const [cx, cy] = RUG;
  ctx.save(); planeF();
  if (r.dark < 0.9) { // warm light pools at night (lamp, monitor, terminal)
    ctx.globalCompositeOperation = 'lighter';
    const lit = 1 - 0.9 * r.dark;
    for (const [x, y, rad, c, k] of [[9.6, 9.25, 2.6, '#ffc878', 0.22], [1.6, 5.2, 1.6, '#7fc8ff', v.act === 'coding' ? 0.2 : 0.06], [1.6, 8.5, 1.5, '#5dff9a', v.act === 'bash' ? 0.16 : 0.04]]) glow(x, y, rad, c, k * (0.35 + 0.65 * NIGHT) * lit);
    ctx.globalCompositeOperation = 'source-over';
  }
  // rune circle (subagents)
  const si = v.summonGlow;
  if (si > 0.02) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `rgba(200,170,255,${0.75 * si})`; ctx.lineWidth = 0.07;
    ctx.beginPath(); ctx.arc(cx, cy, 1.75, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.arc(cx, cy, 1.2, 0, TAU); ctx.stroke();
    for (let k = 0; k < 12; k++) {
      const a = k * TAU / 12 + t * 0.5; const x = cx + Math.cos(a) * 1.48, y = cy + Math.sin(a) * 1.48;
      ctx.beginPath(); ctx.moveTo(x - 0.1, y - 0.1); ctx.lineTo(x + 0.1, y + 0.1); ctx.moveTo(x + 0.1, y - 0.1); ctx.lineTo(x, y + 0.12); ctx.stroke();
    }
    const tri = (rot) => { ctx.beginPath(); for (let k = 0; k < 3; k++) { const a = rot + k * TAU / 3; ctx[k ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * 1.2, cy + Math.sin(a) * 1.2); } ctx.closePath(); ctx.stroke(); };
    tri(-t * 0.3); tri(-t * 0.3 + Math.PI);
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.restore();
}

function wallPattern(r, col, left, t) {
  const Wd = N * 16;
  switch (r.T.wall) {
    case 'planks':
      ctx.fillStyle = rgba(T(dk(col, 0.25)), 0.55);
      for (let u = 11; u < Wd; u += 12) ctx.fillRect(u, 30, 0.9, WH - 30);
      ctx.fillStyle = rgba(T(dk(col, 0.3)), 0.5);
      for (let k = 0; k < 9; k++) { ctx.beginPath(); ctx.ellipse(((k * 47) % Wd) + 5, 40 + ((k * 29) % 70), 1.6, 1, 0, 0, TAU); ctx.fill(); }
      break;
    case 'shiplap':
      ctx.fillStyle = rgba(T(dk(col, 0.12)), 0.8);
      for (let z = 38; z < WH; z += 9) ctx.fillRect(0, z, Wd, 0.8);
      ctx.fillStyle = rgba(T('#5b8fc7'), 0.55); ctx.fillRect(0, 96, Wd, 3);
      break;
    case 'logs':
      for (let z = 0; z < WH; z += 10) {
        ctx.fillStyle = T(z % 20 ? col : dk(col, 0.06)); ctx.fillRect(0, z, Wd, 10);
        ctx.fillStyle = rgba(T(lt(col, 0.25)), 0.7); ctx.fillRect(0, z + 7.5, Wd, 1.6);
        ctx.fillStyle = rgba(T(dk(col, 0.4)), 0.8); ctx.fillRect(0, z, Wd, 1);
        ctx.fillStyle = T(lt(col, 0.18)); ctx.beginPath(); ctx.arc(left ? 1 : Wd - 1, z + 5, 4.6, 0, TAU); ctx.fill();
        ctx.strokeStyle = rgba(T(dk(col, 0.3)), 0.6); ctx.lineWidth = 0.5; ctx.beginPath(); ctx.arc(left ? 1 : Wd - 1, z + 5, 2.4, 0, TAU); ctx.stroke();
      }
      break;
    case 'vines':
      for (let k = 0; k < 7; k++) {
        const u0 = 12 + k * (Wd / 7);
        ctx.strokeStyle = rgba(T('#5a9a46'), 0.7); ctx.lineWidth = 1.2; ctx.beginPath();
        for (let z = WH; z > 34 + (k % 3) * 14; z -= 4) ctx.lineTo(u0 + Math.sin(z * 0.12 + k) * 3, z);
        ctx.stroke();
        ctx.fillStyle = rgba(T('#6cbf4f'), 0.85);
        for (let z = WH - 4; z > 40 + (k % 3) * 14; z -= 9) { const u = u0 + Math.sin(z * 0.12 + k) * 3; ctx.beginPath(); ctx.ellipse(u + (z % 18 ? 3 : -3), z, 2.6, 1.5, z % 18 ? 0.5 : -0.5, 0, TAU); ctx.fill(); }
      }
      break;
    default: // paper: stripes on the left wall, dots on the right
      if (left) { ctx.fillStyle = rgba(T(lt(col, 0.5)), 0.6); for (let u = 6; u < Wd; u += 16) ctx.fillRect(u, 30, 6, WH - 34); }
      else { ctx.fillStyle = rgba(T(lt(col, 0.5)), 0.7); for (let u = 8; u < Wd; u += 13) for (let z = 40; z < WH - 6; z += 13) { ctx.beginPath(); ctx.arc(u + ((z / 13) % 2) * 6, z, 1.6, 0, TAU); ctx.fill(); } }
  }
}

function drawWalls(r, t, v) {
  const { wallL, wallR, trim } = r.pal;
  if (BG()) {
  box(-0.4, -0.4, 0, N + 0.4, 0.4, WH, { top: lt(trim, 0.3), py: wallR, px: trim });
  box(-0.4, 0, 0, 0.4, N, WH, { top: lt(trim, 0.3), py: trim, px: wallL });
  }

  // left wall: striped wallpaper, wainscoting
  ctx.save(); planeX(0, N);
  if (BG()) {
  wallPattern(r, wallL, true, t);
  if (r.T.wall !== 'logs') { ctx.fillStyle = T(dk(wallL, 0.12)); ctx.fillRect(0, 0, N * 16, 30); }
  if (r.T.wall !== 'logs') {
    ctx.fillStyle = T(dk(wallL, 0.25)); ctx.fillRect(0, 28, N * 16, 3); ctx.fillRect(0, 0, N * 16, 4);
    ctx.strokeStyle = rgba(T(dk(wallL, 0.3)), 0.4); ctx.lineWidth = 0.8;
    for (let u = 10; u < N * 16; u += 20) { ctx.strokeRect(u, 7, 14, 17); }
  }
  // painting above the desk (landscape)
  const pu = (N - 6.4) * 16, pw = 32;
  ctx.fillStyle = T('#a0703c'); ctx.fillRect(pu - 2, 64, pw + 4, 30);
  const pg = ctx.createLinearGradient(0, 92, 0, 66); pg.addColorStop(0, '#9fd3ff'); pg.addColorStop(1, '#ffe2c4');
  ctx.fillStyle = T(mix('#9fd3ff', '#ffe2c4', 0.3)); ctx.fillRect(pu, 66, pw, 26);
  ctx.fillStyle = T('#7cc65a'); ctx.beginPath(); ctx.moveTo(pu, 66); ctx.quadraticCurveTo(pu + 10, 80, pu + 18, 70); ctx.quadraticCurveTo(pu + 26, 78, pu + pw, 68); ctx.lineTo(pu + pw, 66); ctx.fill();
  ctx.fillStyle = T('#ffcf5a'); ctx.beginPath(); ctx.arc(pu + 24, 85, 3, 0, TAU); ctx.fill();
  wallTrophies(r); livedLeft(r);
  }
  if (FG()) {
  // clock with the real time
  const cu = (N - 3.5) * 16, cz = 92, d = new Date();
  ctx.fillStyle = T('#8a5a35'); ctx.beginPath(); ctx.arc(cu, cz, 10, 0, TAU); ctx.fill();
  ctx.fillStyle = T('#fff8ea'); ctx.beginPath(); ctx.arc(cu, cz, 8, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#3a2440'; ctx.lineCap = 'round';
  const hand = (ang, len, w) => { ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(cu, cz); ctx.lineTo(cu + Math.sin(ang) * len, cz + Math.cos(ang) * len); ctx.stroke(); };
  hand(((d.getHours() % 12) + d.getMinutes() / 60) / 12 * TAU, 4.5, 1.4);
  hand(d.getMinutes() / 60 * TAU, 6.5, 1);
  ctx.strokeStyle = '#e0435a'; hand(d.getSeconds() / 60 * TAU, 6.5, 0.5);
  }
  if (BG()) {
  // wall lamp
  ctx.fillStyle = T('#c8962e'); ctx.fillRect((N - 1.6) * 16, 74, 3, 8);
  ctx.fillStyle = T('#fff0c0'); ctx.beginPath(); ctx.moveTo((N - 1.6) * 16 - 4, 92); ctx.lineTo((N - 1.6) * 16 + 7, 92); ctx.lineTo((N - 1.6) * 16 + 5, 82); ctx.lineTo((N - 1.6) * 16 - 2, 82); ctx.fill();
  }
  ctx.restore();

  // right wall: dots, window, chalkboard, portal
  ctx.save(); planeY(0, 0);
  if (BG()) {
  wallPattern(r, wallR, false, t);
  if (r.T.wall !== 'logs') {
    ctx.fillStyle = T(dk(wallR, 0.12)); ctx.fillRect(0, 0, N * 16, 30);
    ctx.fillStyle = T(dk(wallR, 0.25)); ctx.fillRect(0, 28, N * 16, 3); ctx.fillRect(0, 0, N * 16, 4);
  }
  }

  // window (live: sky, clouds, rain, birds)
  const wu = 40, ww = 38, wz = 46, wh = 50;
  if (FG()) {
  const sg = ctx.createLinearGradient(0, wz + wh, 0, wz);
  sg.addColorStop(0, SKYC[0]); sg.addColorStop(1, SKYC[2]);
  ctx.fillStyle = T('#8a5a35'); ctx.fillRect(wu - 4, wz - 4, ww + 8, wh + 8);
  ctx.fillStyle = sg; ctx.fillRect(wu, wz, ww, wh);
  if (NIGHT > 0.3) {
    ctx.fillStyle = '#fff6dc'; ctx.beginPath(); ctx.arc(wu + 26, wz + 36, 5, 0, TAU); ctx.fill();
    ctx.fillStyle = SKYC[0]; ctx.beginPath(); ctx.arc(wu + 28.5, wz + 37.5, 4.3, 0, TAU); ctx.fill();
    for (let k = 0; k < 7; k++) { ctx.fillStyle = `rgba(255,255,230,${NIGHT * (0.5 + 0.5 * Math.sin(t * 2 + k))})`; ctx.fillRect(wu + ((k * 13) % ww), wz + 8 + ((k * 17) % 38), 1.2, 1.2); }
  } else {
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    const cx = wu + ((t * 3) % (ww + 20)) - 10;
    for (const [dx, dz, rr] of [[0, 30, 5], [5, 32, 6], [10, 30, 4.5]]) { ctx.beginPath(); ctx.arc(cx + dx, wz + dz, rr, 0, TAU); ctx.fill(); }
  }
  if (RAIN > 0.05) { ctx.fillStyle = `rgba(210,225,255,${0.6 * RAIN})`; for (let k = 0; k < 12; k++) { const u = wu + 2 + ((k * 11.3) % (ww - 4)), z = wz + wh - ((t * (9 + k % 4 * 4) + k * 17) % wh); ctx.beginPath(); ctx.ellipse(u, z, 0.9, 1.4, 0, 0, TAU); ctx.fill(); ctx.fillRect(u - 0.3, z, 0.6, 3); } }
  if (NIGHT < 0.6 && (t % 21) < 2.2) { const k = (t % 21) / 2.2, bu = wu - 4 + k * (ww + 8), bz = wz + 30 + Math.sin(k * 6) * 4, f = Math.sin(t * 18) * 2; ctx.strokeStyle = 'rgba(50,40,70,.8)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(bu - 3, bz + f); ctx.lineTo(bu, bz); ctx.lineTo(bu + 3, bz + f); ctx.stroke(); } // a bird flies past
  ctx.fillStyle = T('#8a5a35'); ctx.fillRect(wu + ww / 2 - 1, wz, 2, wh); ctx.fillRect(wu, wz + wh / 2 - 1, ww, 2);
  ctx.fillStyle = T('#f29fb8');
  ctx.beginPath(); ctx.moveTo(wu - 6, wz + wh + 6); ctx.quadraticCurveTo(wu + 4, wz + 30, wu - 2, wz - 2); ctx.lineTo(wu - 8, wz - 2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(wu + ww + 6, wz + wh + 6); ctx.quadraticCurveTo(wu + ww - 4, wz + 30, wu + ww + 2, wz - 2); ctx.lineTo(wu + ww + 8, wz - 2); ctx.fill();
  ctx.fillStyle = T('#a0703c'); ctx.fillRect(wu - 8, wz - 6, ww + 16, 3);
  if (SEASON === 'winter' || r.theme === 'winter') { ctx.fillStyle = '#f6f9ff'; ctx.fillRect(wu - 8, wz - 3, ww + 16, 2); ctx.fillRect(wu, wz, ww, 3); }
  }
  if (BG()) {

  livedRight(r);
  // chalkboard with tasks
  const bu = 84, bw = 46, bz = 34, bh = 50;
  ctx.fillStyle = T('#9c6b45'); ctx.fillRect(bu - 3, bz - 3, bw + 6, bh + 6);
  ctx.fillStyle = T('#2f5249'); ctx.fillRect(bu, bz, bw, bh);
  const chalk = 'rgba(245,242,230,.92)';
  ptext('TODO', bu + bw / 2, bz + bh - 8, '700 5.5px Fredoka, sans-serif', chalk, 'center');
  const todos = v.todos;
  if (todos.length) {
    const done = todos.filter((x) => x.status === 'completed').length;
    todos.slice(0, 6).forEach((td, i) => {
      const z = bz + bh - 15 - i * 6.2;
      const mark = td.status === 'completed' ? '✓' : td.status === 'in_progress' ? '▸' : '○';
      const col = td.status === 'in_progress' ? 'rgba(255,230,120,.95)' : td.status === 'completed' ? 'rgba(180,240,190,.85)' : chalk;
      ptext(mark, bu + 3, z, '600 4.6px Fredoka, sans-serif', col);
      ptext(td.text.slice(0, 15), bu + 8, z, '500 4.2px Fredoka, sans-serif', col);
      if (td.status === 'completed') { ctx.strokeStyle = 'rgba(180,240,190,.6)'; ctx.lineWidth = 0.4; ctx.beginPath(); ctx.moveTo(bu + 8, z + 1.5); ctx.lineTo(bu + 8 + Math.min(34, td.text.length * 2.2), z + 1.5); ctx.stroke(); }
    });
    ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(bu + 3, bz + 3, bw - 6, 2.4);
    ctx.fillStyle = 'rgba(160,240,170,.9)'; ctx.fillRect(bu + 3, bz + 3, (bw - 6) * done / todos.length, 2.4);
  } else {
    ctx.strokeStyle = chalk; ctx.lineWidth = 0.7;
    ctx.strokeRect(bu + 5, bz + 22, 10, 7); ctx.strokeRect(bu + 30, bz + 22, 10, 7); ctx.strokeRect(bu + 17, bz + 8, 10, 7);
    ctx.beginPath(); ctx.moveTo(bu + 15, bz + 25.5); ctx.lineTo(bu + 30, bz + 25.5); ctx.moveTo(bu + 22, bz + 22); ctx.lineTo(bu + 22, bz + 15); ctx.stroke();
  }
  ctx.fillStyle = T('#8a5a35'); ctx.fillRect(bu - 4, bz - 6, bw + 8, 3);

  }
  // magic portal
  const pc = 146, pz = 52, pi = v.portal;
  const arch = (rad, w) => { ctx.beginPath(); ctx.moveTo(pc - w, 2); ctx.lineTo(pc - w, pz); ctx.arc(pc, pz, rad, Math.PI, 0, true); ctx.lineTo(pc + w, 2); ctx.closePath(); };
  if (BG()) {
  arch(16, 16); ctx.fillStyle = T('#8d8aa6'); ctx.fill();
  ctx.strokeStyle = rgba(T('#5c5975'), 0.7); ctx.lineWidth = 0.8;
  for (let k = 0; k < 7; k++) { const a = Math.PI * k / 6; ctx.beginPath(); ctx.moveTo(pc + Math.cos(a) * 11, pz + Math.sin(a) * 11); ctx.lineTo(pc + Math.cos(a) * 16, pz + Math.sin(a) * 16); ctx.stroke(); }
  for (const z of [12, 26, 40]) { ctx.beginPath(); ctx.moveTo(pc - 16, z); ctx.lineTo(pc - 11, z); ctx.moveTo(pc + 11, z); ctx.lineTo(pc + 16, z); ctx.stroke(); }
  }
  if (FG()) {
  ctx.save(); arch(11, 11); ctx.clip();
  const vg = ctx.createRadialGradient(pc, pz - 12, 2, pc, pz - 12, 40);
  vg.addColorStop(0, mix('#f3d9ff', '#ffffff', pi * 0.5)); vg.addColorStop(0.4, '#a170ff'); vg.addColorStop(1, '#2d1a6b');
  ctx.fillStyle = vg; ctx.fillRect(pc - 12, 0, 24, 70);
  ctx.strokeStyle = `rgba(230,210,255,${0.35 + 0.5 * pi})`; ctx.lineWidth = 1.2;
  const sp = t * (0.8 + pi * 3);
  for (let k = 0; k < 4; k++) { ctx.beginPath(); for (let s = 0; s < 1; s += 0.04) { const a = sp + k * TAU / 4 + s * 7, rr = s * 14; ctx[s ? 'lineTo' : 'moveTo'](pc + Math.cos(a) * rr, pz - 12 + Math.sin(a) * rr * 1.2); } ctx.stroke(); }
  ctx.restore();
  }
  ctx.restore();
}

// Footprints of big furniture (for contact shadows): [x, y, w, d]
const FOOTPRINTS = [[0, 0.5, 0.85, 2.4], [0, 4.0, 1.5, 2.65], [0, 7.4, 1.35, 2.2], [7.9, 9.6, 1.25, 1.25], [9.35, 9.0, 0.5, 0.5], [10.0, 6.42, 1.75, 2.38], [2.25, 0.75, 0.35, 0.35], [0.25, 3.15, 0.55, 0.55], [0.45, 10.45, 0.6, 0.6]];

// A potted plant that grows with every finished task (Stop events): sprout → bush → flowering.
function drawGrowingPlant(r, t, x, y) {
  const n = (r.data && r.data.done) || 0, stage = Math.min(5, n);
  box(x - 0.3, y - 0.3, 0, 0.6, 0.6, 14, '#d9825b');
  box(x - 0.34, y - 0.34, 14, 0.68, 0.68, 3, '#c46f4b');
  const [px, py] = P(x, y, 17);
  ctx.fillStyle = T('#6b4a35'); ctx.beginPath(); ctx.ellipse(px, py, 8, 4, 0, 0, TAU); ctx.fill();
  const h = 6 + stage * 6, sway = Math.sin(t * 1.3) * (1 + stage * 0.3);
  ctx.strokeStyle = T('#4f9a3c'); ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(px, py); ctx.quadraticCurveTo(px + sway, py - h * 0.6, px + sway * 1.4, py - h); ctx.stroke();
  ctx.fillStyle = T('#6cbf4f');
  const leaves = 2 + stage * 2;
  for (let k = 0; k < leaves; k++) {
    const f = (k + 1) / (leaves + 1), side = k % 2 ? 1 : -1, lx = px + sway * f * 1.4 + side * (3 + stage * 0.6), ly = py - h * f;
    ctx.beginPath(); ctx.ellipse(lx, ly, 2.2 + stage * 0.35, 4 + stage * 0.4, side * 0.9, 0, TAU); ctx.fill();
  }
  if (stage >= 3) for (let k = 0; k < stage - 2; k++) {                   // blossoms
    const a = k * 2.1 + 0.6, bx = px + sway * 1.3 + Math.cos(a) * 5, by = py - h + 2 + Math.sin(a) * 3;
    ctx.fillStyle = T(['#ff8fab', '#ffd36b', '#c79bff'][k % 3]); ctx.beginPath(); ctx.arc(bx, by, 2.4, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff3b0'; ctx.fillRect(bx - 0.6, by - 0.6, 1.2, 1.2);
  }
}

// Furniture: array of [depth, draw fn] – sorted together with the character.
function furniture(r, t, v) {
  const L = [];
  const add = (d, fn, live) => L.push([d, fn, !!live]);   // live: animated right now, never cached
  const active = v.act;

  add(2.1, () => { // bookshelf
    box(0, 0.5, 0, 0.85, 2.4, 100, '#9c6b45');
    ctx.save(); planeX(0.85, 2.9);
    ctx.fillStyle = T('#6e4529'); ctx.fillRect(1.5, 3, 35.4, 94);
    ctx.fillStyle = T('#b07c50');
    for (const z of [3, 26, 49, 72, 95]) ctx.fillRect(0, z, 38.4, 3);
    const glowBook = (active === 'reading' || active === 'searching') ? Math.floor(t * 0.7) % r.books.length : -1;
    r.books.forEach((b, i) => {
      if (i === glowBook) return;
      const z0 = 6 + b.shelf * 23;
      ctx.fillStyle = T(b.c);
      if (b.lean) { ctx.save(); ctx.translate(b.u, z0); ctx.rotate(-0.25); ctx.fillRect(0, 0, b.w, b.h); ctx.restore(); }
      else ctx.fillRect(b.u, z0, b.w, b.h);
      ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(b.u + 0.5, z0 + b.h - 4, b.w - 1, 1);
    });
    ctx.restore();
    // little plant on top
    const [px, py] = P(0.42, 1.2, 100);
    ctx.fillStyle = T('#d9825b'); ctx.fillRect(px - 4, py - 7, 8, 7);
    ctx.fillStyle = T('#6cbf4f');
    for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.ellipse(px + (k - 2) * 3.2, py - 9 + Math.abs(k - 2) * 1.5 + Math.sin(t + k) * 0.6, 2.2, 5, (k - 2) * 0.4, 0, TAU); ctx.fill(); }
    ctx.strokeStyle = T('#5aa642'); ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(px + 3, py - 3); ctx.quadraticCurveTo(px + 9, py + 10, px + 6, py + 24 + Math.sin(t) * 2); ctx.stroke();
  }, active === 'reading' || active === 'searching');

  add(3.6, () => { // flower pot between the bookshelf and the desk
    box(0.25, 3.15, 0, 0.55, 0.55, 15, '#d9825b');
    const [px, py] = P(0.52, 3.42, 15);
    ctx.fillStyle = T('#4fae5a');
    for (let k = 0; k < 7; k++) { const a = -Math.PI / 2 + (k - 3) * 0.38 + Math.sin(t * 0.9 + k) * 0.05; ctx.beginPath(); ctx.ellipse(px + Math.cos(a) * 10, py + Math.sin(a) * 14, 3.2, 9, a + Math.PI / 2, 0, TAU); ctx.fill(); }
  });

  add(6.0, () => { // desk + monitor
    for (const [x, y] of [[0.1, 4.1], [1.2, 4.1], [0.1, 6.35], [1.2, 6.35]]) box(x, y, 0, 0.15, 0.15, 34, '#8a5a35');
    box(0.05, 5.5, 16, 1.2, 0.85, 18, '#b07c50');
    box(0, 4.0, 34, 1.5, 2.65, 5, '#c48a58');
    box(0.3, 5.15, 39, 0.15, 0.3, 7, '#6d6275');
    box(0.13, 4.3, 46, 0.2, 2.0, 37, '#4a4057');
    ctx.save(); planeX(0.33, 6.3);
    ctx.fillStyle = '#18203a'; ctx.fillRect(2, 49, 28, 31);
    ctx.save(); ctx.beginPath(); ctx.rect(2, 49, 28, 31); ctx.clip();
    if (active === 'coding' && v.sub === 'docs') {
      const off = (t * 6) % 4.5;
      for (let i = 0; i < 9; i++) { const w = i % 4 === 3 ? 10 : 22 - (i * 7) % 6; ctx.fillStyle = 'rgba(230,230,240,.85)'; ctx.fillRect(4, 77 - i * 4.5 + off - 4.5, w, 1.4); }
    } else if (active === 'coding' && r.data.diff && r.data.diff.file) {
      drawDiff(r, r.data.diff);
    } else if (active === 'coding') {
      const off = (t * 14) % 4.5;
      for (let i = 0; i < 9; i++) {
        const k = (i + Math.floor(t * 14 / 4.5)) % r.codeW.length, [w, ind, c] = r.codeW[k];
        ctx.fillStyle = c; ctx.fillRect(4 + ind, 77 - i * 4.5 + off - 4.5, w, 1.8);
      }
    } else if (active === 'sleep') {
      ctx.fillStyle = '#05070d'; ctx.fillRect(2, 49, 28, 31);
    } else {
      ctx.fillStyle = 'rgba(140,200,255,.6)'; ctx.fillRect(4, 74, 10, 1.6); ctx.fillRect(4, 70, 16, 1.6); ctx.fillRect(4, 65, 2.5, 2.5);
    }
    ctx.restore(); ctx.restore();
    box(0.65, 4.85, 39, 0.35, 1.05, 2, '#efe8f6');
    box(0.85, 6.0, 39, 0.22, 0.22, 7, '#f48fb1');
    if (active === 'coding') { const [mx, my] = P(0.9, 6.1, 48); for (let k = 0; k < 2; k++) { ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(mx + k * 3, my); ctx.quadraticCurveTo(mx + k * 3 + Math.sin(t * 3 + k) * 3, my - 5, mx + k * 3, my - 10); ctx.stroke(); } }
  }, active === 'coding');

  // chair
  add(7.0, () => { box(2.12, 5.2, 0, 0.14, 0.14, 20, '#6d6275'); box(1.88, 4.95, 20, 0.7, 0.7, 5, r.pal.chair); });
  add(7.95, () => box(2.55, 4.95, 22, 0.15, 0.7, 26, r.pal.chair));

  add(9.1, () => { // desk with the retro terminal
    for (const [x, y] of [[0.1, 7.5], [1.15, 7.5], [0.1, 9.45], [1.15, 9.45]]) box(x, y, 0, 0.12, 0.12, 32, '#7a5240');
    box(0, 7.4, 32, 1.35, 2.2, 6, '#9a7058');
    box(0.08, 7.9, 38, 0.6, 1.2, 30, '#c9bfa9');                     // CRT back
    box(0.68, 7.75, 38, 0.3, 1.5, 36, { top: '#efe8d6', py: '#e2dac8', px: '#d6cdb8' }); // front bezel
    ctx.save(); planeX(0.98, 9.25);
    drawTerminalScreen(r, t, v);
    ctx.restore();
    box(1.02, 8.05, 38, 0.28, 0.95, 2, '#ddd5c3');                    // keyboard
    box(0.2, 9.05, 38, 0.3, 0.3, 6, '#d9825b');                       // cactus
    const [kx, ky] = P(0.35, 9.2, 44);
    ctx.fillStyle = T('#5aa642'); rrect(kx - 2.5, ky - 11, 5, 12, 2.5); ctx.fill(); rrect(kx + 1.5, ky - 7, 4, 2.4, 1.2); ctx.fill(); rrect(kx + 3.2, ky - 10, 2.2, 5, 1.1); ctx.fill();
  }, active === 'bash');
  add(10.6, () => { box(2.17, 8.43, 0, 0.14, 0.14, 18, '#6d6275'); box(1.98, 8.22, 18, 0.55, 0.55, 4, r.pal.chair); }); // stool
  if (active === 'bash' && v.sub === 'install') {
    add(11.6, () => { box(1.6, 9.0, 0, 0.75, 0.75, 22, '#d4a373'); box(2.45, 9.2, 0, 0.6, 0.6, 16, '#c49060'); box(1.7, 9.1, 22, 0.55, 0.55, 14, '#e0b383'); });
  }

  add(2.9, () => { // globe
    box(2.25, 0.75, 0, 0.35, 0.35, 28, '#8a5a35');
    const [gx, gy] = P(2.42, 0.92, 40);
    ctx.save(); ctx.beginPath(); ctx.arc(gx, gy, 8, 0, TAU); ctx.fillStyle = T('#7ec8e3'); ctx.fill(); ctx.clip();
    const rot = t * (v.act === 'research' ? 1.2 : 0.15);
    ctx.fillStyle = T('#8fd16b');
    for (let k = 0; k < 4; k++) { const x = gx - 12 + ((rot * 8 + k * 7) % 24); ctx.beginPath(); ctx.ellipse(x, gy - 3 + k * 2.2, 3.5, 2.2, k, 0, TAU); ctx.fill(); }
    ctx.restore();
    ctx.strokeStyle = T('#c8962e'); ctx.lineWidth = 1.3; ctx.beginPath(); ctx.arc(gx, gy, 9.5, -1.9, 1.3); ctx.stroke();
  }, active === 'research');

  add(4.6, () => { // telescope
    const top = P(3.95, 1.1, 40);
    ctx.strokeStyle = T('#8a5a35'); ctx.lineWidth = 1.6;
    for (const f of [P(3.65, 1.35), P(4.25, 1.3), P(3.95, 0.75)]) { ctx.beginPath(); ctx.moveTo(top[0], top[1]); ctx.lineTo(f[0], f[1]); ctx.stroke(); }
    const a = P(3.6, 1.55, 46), b = P(4.35, 0.6, 72);
    ctx.strokeStyle = T('#d4a24c'); ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    ctx.strokeStyle = T('#a87a2c'); ctx.lineWidth = 6.5; ctx.beginPath(); ctx.moveTo(lerp(a[0], b[0], 0.55), lerp(a[1], b[1], 0.55)); ctx.lineTo(lerp(a[0], b[0], 0.6), lerp(a[1], b[1], 0.6)); ctx.stroke();
    ctx.fillStyle = T('#fff2c2'); ctx.beginPath(); ctx.arc(b[0], b[1], 2.8, 0, TAU); ctx.fill();
    ctx.lineCap = 'butt';
  });

  // ── rest zone (front right): armchair, lamp, bed ──
  add(18.2, () => { box(7.95, 9.6, 16, 1.15, 0.28, 32, r.pal.arm); box(7.9, 9.7, 16, 0.22, 1.15, 12, r.pal.arm); }); // backrest + left armrest
  add(18.4, () => { box(7.95, 9.7, 0, 1.15, 1.15, 16, dk(r.pal.arm, 0.1)); box(8.1, 9.9, 16, 0.85, 0.95, 4, lt(r.pal.arm, 0.2)); });
  add(19.3, () => box(8.9, 9.7, 16, 0.22, 1.15, 12, r.pal.arm));
  add(18.9, () => { // side table with lamp
    box(9.35, 9.0, 0, 0.5, 0.5, 22, '#9c6b45');
    const [lx, ly] = P(9.6, 9.25, 22);
    ctx.strokeStyle = T('#6d6275'); ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx, ly - 18); ctx.stroke();
    ctx.fillStyle = mix(T('#ffd6a0'), '#fff3c8', NIGHT * (1 - r.dark)); ctx.beginPath(); ctx.moveTo(lx - 7, ly - 16); ctx.lineTo(lx + 7, ly - 16); ctx.lineTo(lx + 4, ly - 26); ctx.lineTo(lx - 4, ly - 26); ctx.fill();
  });
  add(17.65, () => {
    box(10.0, 6.42, 0, 1.75, 0.16, 36, '#8a5a35');                    // headboard
    box(10.0, 6.58, 0, 1.75, 2.1, 13, '#a87a50');                     // frame
    box(10.08, 6.63, 13, 1.6, 1.98, 6, '#fff6ea');                    // mattress
    box(10.23, 6.7, 19, 1.3, 0.5, 4, '#ffffff');                      // pillow
  });
  add(19.25, () => {                                                   // duvet
    box(10.05, 7.45, 19, 1.66, 1.2, 3.5, { top: lt(r.pal.rug, 0.15), py: r.pal.rug2, px: dk(r.pal.rug2, 0.1) });
    const [a1, b1] = P(10.05, 7.85, 22.5), [a2, b2] = P(11.71, 7.85, 22.5);
    ctx.strokeStyle = rgba(T(lt(r.pal.rug, 0.5)), 0.7); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(a1, b1); ctx.lineTo(a2, b2); ctx.stroke();
  });
  add(19.85, () => box(10.0, 8.66, 0, 1.75, 0.14, 21, '#8a5a35'));  // footboard

  add(13.3, () => { // easel (looking at images and PDFs) – back right corner
    const top = P(11.0, 2.1, 50);
    ctx.strokeStyle = T('#8a5a35'); ctx.lineWidth = 1.6;
    for (const f of [P(10.65, 2.25), P(11.4, 2.25), P(11.0, 1.75)]) { ctx.beginPath(); ctx.moveTo(top[0], top[1]); ctx.lineTo(f[0], f[1]); ctx.stroke(); }
    ctx.save(); planeY(2.15, 10.55);
    ctx.fillStyle = T('#a0703c'); ctx.fillRect(-1, 16, 17, 2.5);
    ctx.fillStyle = T('#fffaf0'); ctx.fillRect(0, 19, 15, 22);
    const g = ctx.createLinearGradient(0, 40, 0, 26); g.addColorStop(0, T('#ffd1a1')); g.addColorStop(1, T('#9fd3ff'));
    ctx.fillStyle = g; ctx.fillRect(1.2, 26, 12.6, 13.8);
    ctx.fillStyle = T('#7cc65a'); ctx.beginPath(); ctx.moveTo(1.2, 26); ctx.quadraticCurveTo(5, 33, 8, 29); ctx.quadraticCurveTo(11, 33, 13.8, 28); ctx.lineTo(13.8, 26); ctx.fill();
    ctx.fillStyle = T('#ff9a4a'); ctx.beginPath(); ctx.arc(10, 36, 2, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(60,40,60,.5)'; ctx.fillRect(1.2, 21, 8, 1); ctx.fillRect(1.2, 23, 11, 1);
    ctx.restore();
  });
  add(12.6, () => { // paint pots next to the easel
    for (const [x, y, c] of [[10.2, 2.55, '#ff8fab'], [10.45, 2.75, '#8fd3ff'], [10.15, 2.95, '#ffd36b']]) { box(x, y, 0, 0.18, 0.18, 5, '#f2efe8'); const [px, py] = P(x + 0.09, y + 0.09, 5); ctx.fillStyle = T(c); ctx.beginPath(); ctx.ellipse(px, py, 2.6, 1.3, 0, 0, TAU); ctx.fill(); }
  });

  // ── front-left corner: the growing plant (grows with finished tasks) ──
  add(12.0, () => drawGrowingPlant(r, t, 0.75, 10.75), true);

  // the cat: naps on the rug, sometimes walks over to Claude, sleeps on the bed with it at night
  const cat = r.cat;
  add(cat.x + cat.y + 0.02, () => drawCat(cat, t, active === 'asking'), true);

  // lanterns and flowers along the island edge
  add(30, () => {
    const snowy = r.theme === 'winter' || (SEASON === 'winter' && r.theme !== 'sea');
    for (const f of r.flowers) {
      const [x, y] = P(f.x, f.y);
      if (snowy) { ctx.fillStyle = 'rgba(250,252,255,.95)'; ctx.beginPath(); ctx.ellipse(x, y - 1, 4 + (f.x * 7 % 3), 2, 0, Math.PI, TAU); ctx.fill(); continue; }
      if (f.kind === 'shell') { ctx.fillStyle = T('#ffd9cf'); ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, 3.4, Math.PI * 1.1, Math.PI * 1.9); ctx.fill(); ctx.strokeStyle = 'rgba(200,120,110,.6)'; ctx.lineWidth = 0.4; for (let k = -1; k <= 1; k++) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + k * 2, y - 3); ctx.stroke(); } continue; }
      if (f.kind === 'star') { ctx.fillStyle = T('#ff9a6a'); ctx.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? 1.2 : 3; ctx.lineTo(x + Math.cos(a) * rr, y - 2 + Math.sin(a) * rr * 0.6); } ctx.fill(); continue; }
      if (f.kind === 'shroom') { ctx.fillStyle = '#f4ead8'; ctx.fillRect(x - 0.8, y - 4, 1.6, 4); ctx.fillStyle = T('#e0435a'); ctx.beginPath(); ctx.ellipse(x, y - 4, 3.6, 2.4, 0, Math.PI, TAU); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillRect(x - 1.8, y - 5.4, 1, 1); ctx.fillRect(x + 1, y - 5.8, 1, 1); continue; }
      if (f.tuft) { ctx.strokeStyle = T('#5aa642'); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x - 2, y); ctx.lineTo(x - 3, y - 4); ctx.moveTo(x, y); ctx.lineTo(x, y - 5); ctx.moveTo(x + 2, y); ctx.lineTo(x + 3, y - 4); ctx.stroke(); }
      else { ctx.strokeStyle = T('#5aa642'); ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 4); ctx.stroke(); ctx.fillStyle = T(f.c); ctx.beginPath(); ctx.arc(x, y - 5, 1.8, 0, TAU); ctx.fill(); ctx.fillStyle = '#ffe9a0'; ctx.fillRect(x - 0.5, y - 5.5, 1, 1); }
    }
    if (snowy) { // a little snowman at the front
      const [sx, sy] = P(2.2, N + 0.45);
      ctx.fillStyle = '#fbfdff'; ctx.beginPath(); ctx.arc(sx, sy - 6, 6.5, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.arc(sx, sy - 16, 4.6, 0, TAU); ctx.fill();
      ctx.fillStyle = '#3a2440'; ctx.fillRect(sx - 2, sy - 17.5, 1, 1); ctx.fillRect(sx + 1, sy - 17.5, 1, 1);
      ctx.fillStyle = '#ff9a4a'; ctx.beginPath(); ctx.moveTo(sx, sy - 16); ctx.lineTo(sx + 4.5, sy - 15.2); ctx.lineTo(sx, sy - 14.8); ctx.fill();
      ctx.fillStyle = '#e0435a'; ctx.fillRect(sx - 4.4, sy - 12.6, 8.8, 1.8);
    }
    for (const [x, y] of [[-M + 0.35, N + M - 0.35], [N + M - 0.35, N + M - 0.35], [N + M - 0.35, -M + 0.35]]) {
      if (r.theme === 'sea' && y < 0) continue;                         // the lighthouse stands there
      const [lx, ly] = P(x, y);
      ctx.fillStyle = T('#5c4a5e'); ctx.fillRect(lx - 1, ly - 26, 2, 26);
      ctx.fillStyle = T('#3f3346'); ctx.fillRect(lx - 4, ly - 34, 8, 2);
      ctx.fillStyle = mix('#ffe9a8', '#ffd36b', NIGHT); ctx.fillRect(lx - 3, ly - 32, 6, 7);
    }
  });
  return L;
}

function updateCat(r, dt, now, a, inBed) {
  const c = r.cat, home = [4.3, 8.0], bed = [11.15, 8.3];
  let goal = null;
  if (inBed) goal = bed;                                                // bedtime together
  else if (c.mode === 'bed') { c.mode = 'home'; c.z = 0; }
  if (!inBed) {
    if (c.mode === 'sleep' && now > c.until) c.mode = 'visit';
    if (c.mode === 'visit') goal = [clamp(r.x + 0.9, 0.6, N - 0.6), clamp(r.y + 0.8, 0.6, N - 0.6)];
    if (c.mode === 'sit') { if (now > c.until || Math.hypot(r.x + 0.9 - c.x, r.y + 0.8 - c.y) > 1.2) c.mode = 'home'; }
    if (c.mode === 'home') goal = home;
  }
  if (goal) {
    const dx = goal[0] - c.x, dy = goal[1] - c.y, d = Math.hypot(dx, dy);
    if (d > 0.06) { const k = Math.min(1, 1.3 * dt / d); c.x += dx * k; c.y += dy * k; c.walking = true; c.face = dx - dy > 0 ? 1 : -1; c.z = 0; }
    else {
      c.walking = false;
      if (inBed) { c.mode = 'bed'; c.z = 22; }
      else if (c.mode === 'visit') { c.mode = 'sit'; c.until = now + 12000 + Math.random() * 8000; }
      else if (c.mode === 'home') { c.mode = 'sleep'; c.until = now + 30000 + Math.random() * 45000; }
    }
  } else c.walking = false;
}
function drawCat(c, t, alert) {
  const [cx, cy] = P(c.x, c.y, c.z || 0);
  const sleeping = (c.mode === 'sleep' || c.mode === 'bed') && !alert, sitting = c.mode === 'sit' && !c.walking;
  ctx.save(); ctx.translate(cx, cy); if (c.face < 0) ctx.scale(-1, 1);
  ctx.fillStyle = 'rgba(50,25,60,.18)'; ctx.beginPath(); ctx.ellipse(0, 0, 11, 4, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = T('#f0a35e'); ctx.strokeStyle = T('#f0a35e'); ctx.lineWidth = 3; ctx.lineCap = 'round';
  const step = c.walking ? Math.sin(t * 14) : 0;
  if (c.walking || sitting) { // legs
    ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(-5, -4); ctx.lineTo(-5 + step * 2, 0); ctx.moveTo(4, -4); ctx.lineTo(4 - step * 2, 0); ctx.stroke(); ctx.lineWidth = 3;
  }
  const by = c.walking ? -7 : sitting ? -6 : -4, hy = sleeping ? -6 : sitting ? -15 : -12;
  ctx.beginPath(); ctx.moveTo(-8, by + 1); ctx.quadraticCurveTo(-16, by - 4 + Math.sin(t * (c.walking ? 6 : 1.6)) * 3, -13, by - 10 + Math.sin(t * 1.6) * 2); ctx.stroke(); // tail
  ctx.beginPath(); ctx.ellipse(0, by, sitting ? 7 : 10, 6, 0, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(8, hy, 5, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.moveTo(4, hy - 2); ctx.lineTo(5, hy - 8); ctx.lineTo(8, hy - 4); ctx.moveTo(9, hy - 4); ctx.lineTo(12, hy - 8); ctx.lineTo(12, hy - 2); ctx.fill();
  ctx.fillStyle = T('#d9874a'); ctx.fillRect(-2, by - 5, 2, 5); ctx.fillRect(3, by - 5, 2, 5);
  ctx.strokeStyle = '#3a2440'; ctx.lineWidth = 0.8;
  if (!sleeping) { ctx.fillStyle = '#3a2440'; ctx.fillRect(6, hy - 1, 1.2, 1.6); ctx.fillRect(10, hy - 1, 1.2, 1.6); }
  else { ctx.beginPath(); ctx.arc(6.5, hy, 1, 0.2, Math.PI - 0.2); ctx.moveTo(11, hy); ctx.arc(10, hy, 1, 0.2, Math.PI - 0.2); ctx.stroke(); }
  ctx.lineCap = 'butt'; ctx.restore();
  if (sleeping && (t % 3) < 1.6) { ctx.fillStyle = 'rgba(160,180,255,.7)'; ctx.font = '600 6px Fredoka, sans-serif'; ctx.fillText('z', cx + 8, cy - 14 - (t % 3) * 4); }
}

// Retro terminal content (screen plane: u 2–22, v 42–70, v goes up)
const SPIN = '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏';
function drawTerminalScreen(r, t, v) {
  ctx.fillStyle = '#0a140f'; ctx.fillRect(2, 42, 20.5, 28);
  if (v.act === 'sleep') return;
  const on = v.act === 'bash';
  ctx.save(); ctx.beginPath(); ctx.rect(2, 42, 20.5, 28); ctx.clip();
  const G = '#7dffa8', D = 'rgba(125,255,168,.45)', F = '500 3.3px JetBrains Mono, monospace';
  if (!on) {
    ptext('$', 3.2, 66, F, D);
    ctx.fillStyle = D; ctx.fillRect(5.6, 65.6, 1.8, 2.6);
    ctx.restore(); return;
  }
  const el = (performance.now() - r.recvAt) / 1000;                    // time since the command started
  const cmd = String(r.data.detail || '').slice(0, 13);
  ptext('$ ' + cmd, 3.2, 66, F, G);
  const line = (i, txt, col) => ptext(txt, 3.2, 61 - i * 4.3, F, col || D);
  const sub = v.sub;
  if (sub === 'test') {
    const names = ['cart', 'api', 'auth', 'utils', 'db'];
    const n = Math.min(5, Math.floor(el * 2.2));
    for (let i = 0; i < n; i++) line(i, (i === 3 && (r.seq % 3 === 0) ? '✗ ' : '✓ ') + names[i], i === 3 && r.seq % 3 === 0 ? '#ff6b7a' : G);
  } else if (sub === 'git' || sub === 'push') {
    const g = sub === 'push' ? ['* main', '|  ↑ origin', '|  push ok ✓'] : ['* main', '|\\', '| * feat', '|/'];
    g.slice(0, Math.min(g.length, Math.floor(el * 2.5))).forEach((x, i) => line(i, x, i ? D : G));
  } else if (sub === 'install' || sub === 'build' || sub === 'deploy') {
    const k = Math.min(1, (el * 0.35) % 1.15);
    line(0, sub === 'install' ? 'fetching…' : sub === 'deploy' ? 'uploading…' : 'compiling…');
    ctx.strokeStyle = G; ctx.lineWidth = 0.5; ctx.strokeRect(3.2, 50, 17, 3);
    ctx.fillStyle = G; ctx.fillRect(3.6, 50.4, 16.2 * k, 2.2);
    ptext(Math.round(k * 100) + '%', 3.2, 45.5, F, G);
  } else if (sub === 'db') {
    ctx.strokeStyle = D; ctx.lineWidth = 0.4;
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(3, 61 - i * 4); ctx.lineTo(21, 61 - i * 4); ctx.stroke(); }
    for (const u of [3, 9, 15, 21]) { ctx.beginPath(); ctx.moveTo(u, 61); ctx.lineTo(u, 49); ctx.stroke(); }
    line(3, '(3 rows)', G);
  } else if (sub === 'lint') {
    line(0, 'checking…'); if (el > 1) line(1, '✨ 0 problems', G);
  } else if (sub === 'watch') {
    line(0, SPIN[Math.floor(t * 10) % SPIN.length] + ' running…', G);
    line(1, 'elapsed ' + Math.floor(el) + 's');
  } else {
    const off = (t * 9) % 4.3;                                          // scrolling output
    for (let i = 0; i < 5; i++) { const w = 4 + ((i * 7 + r.seq) % 13); ctx.fillStyle = D; ctx.fillRect(3.2, 58 - i * 4.3 + off - 4.3, w, 1.5); }
  }
  if (Math.floor(t * 2.5) % 2) { ctx.fillStyle = G; ctx.fillRect(19.4, 43.5, 1.8, 2.6); }
  ctx.restore();
}

// ───────────────────────── per-room logic ─────────────────────────
function visualAct(r, now) {
  const s = r.data;
  if (s.ending) return 'leave';
  let a = s.act;
  if (a === 'arrive' && now - r.recvAt > 3500) a = 'lounge';
  if (a === 'idle') a = s.sub === 'done' && now - r.recvAt < 2600 ? 'celebrate' : 'sleep';
  if (s.phase === 'post' && !['idle', 'asking', 'leave', 'arrive'].includes(s.act) && now - r.recvAt > 3500) a = 'thinking';
  return a;
}

// ── little Claudes (subagents) ──
const KID = { lvl: 0, name: 'mini', size: 0.5, col: '#EE9C7C', aura: 0 };
const KID_OFF = [[0.75, 0.75], [-0.35, 1.05], [1.05, -0.45], [0.35, 1.45], [1.35, 0.55], [-0.55, 0.45]];
function syncKids(r, now) {
  const s = r.data, list = (s.kids || []).slice(0, 6);
  const n = Math.min(6, Math.max(s.subagents || 0, list.length));
  const seen = new Set();
  const poof = (x, y) => { const [px, py] = P(x, y, 10); for (let k = 0; k < 12; k++) emit(r, { type: 'spark', x: px + (Math.random() - 0.5) * 16, y: py - Math.random() * 14, vx: (Math.random() - 0.5) * 30, vy: -10 - Math.random() * 20, life: 0.9, size: 1.8, color: '#ffd6c4' }); };
  for (let i = 0; i < n; i++) {
    const d = list[i] || { id: 'anon' + i, act: '' };
    let k = r.kids.get(d.id);
    if (!k && !String(d.id).startsWith('anon')) {                      // a real id takes over a waiting 'anon' kid
      const anon = [...r.kids.values()].find((x) => String(x.id).startsWith('anon') && !x.gone && !seen.has(x.id));
      if (anon) { r.kids.delete(anon.id); anon.id = d.id; k = anon; r.kids.set(d.id, k); }
    }
    if (!k) { k = { id: d.id, x: RUG[0], y: RUG[1], face: 1, walking: false, born: now, phase: Math.random() * TAU, gone: 0 }; r.kids.set(d.id, k); poof(RUG[0], RUG[1]); }
    k.i = i; k.data = d; k.gone = 0; k.ret = 0; seen.add(d.id);
  }
  for (const [id, k] of r.kids) {
    if (seen.has(id)) continue;
    if (!k.gone && !k.ret) k.ret = now;                               // finished: walk the result over to the big Claude
    if (k.ret && !k.gone && (Math.hypot(k.x - r.x, k.y - r.y) < 0.75 || now - k.ret > 4000)) {
      k.gone = now; poof(k.x, k.y);
      const [mx, my] = P(r.x, r.y, 30); for (let j = 0; j < 10; j++) emit(r, { type: 'spark', x: mx + (Math.random() - 0.5) * 20, y: my - Math.random() * 20, vx: (Math.random() - 0.5) * 20, vy: -15 - Math.random() * 15, life: 1, size: 2, color: '#fff3a0' });
    }
    if (k.gone && now - k.gone > 500) r.kids.delete(id);
  }
}
function updateKid(k, t, dt, r) {
  const d = k.data || {};
  let tx, ty;
  k.st = null;
  if (k.ret) { tx = r.x + 0.55; ty = r.y + 0.55; }
  else if (d.act && ST[d.act] && !['summon', 'asking', 'idle', 'thinking', 'arrive', 'leave'].includes(d.act)) {
    k.st = stationFor(d.act, d.sub);
    const o = KID_OFF[k.i % KID_OFF.length];
    tx = clamp(k.st.x + o[0], 0.5, N - 0.5); ty = clamp(k.st.y + o[1], 0.5, N - 0.5);
  } else { const a = t * 0.3 + k.i * TAU / 6; tx = RUG[0] + Math.cos(a) * 1.3; ty = RUG[1] + Math.sin(a) * 1.3; }
  const dx = tx - k.x, dy = ty - k.y, dist = Math.hypot(dx, dy);
  if (dist > 0.05) {
    const m = Math.min(1, (2.4 * dt) / dist); k.x += dx * m; k.y += dy * m; k.walking = dist > 0.12;
    if (Math.abs(dx - dy) > 0.02) k.face = dx - dy > 0 ? 1 : -1;
  } else k.walking = false;
  if (!k.walking && k.st) k.face = k.st.face;
}

function updateRoom(r, t, dt, now) {
  const s = r.data;
  const a = visualAct(r, now);
  if (a !== r.vact) { r.vact = a; r.vsince = now; }
  if (a !== 'sleep' && r.prevVact === 'sleep' && r.wasInBed) { r.wakeUntil = now + 1700; r.x = ST.wake.x; r.y = ST.wake.y; r.face = -1; } // gets out of bed
  r.prevVact = a; r.wasInBed = a === 'sleep' && !r.walking;
  if (now < r.wakeUntil) { r.walking = false; r.sitZ = 0; return; }       // yawning and stretching next to the bed
  const st = stationFor(a, s.sub);
  if (st.wander) {
    if (now > r.wanderAt) { r.wanderAt = now + 1600 + Math.random() * 1400; r.tx = 4 + Math.random() * 4; r.ty = 4.6 + Math.random() * 4; }
  } else { r.tx = st.x; r.ty = st.y; }
  const dx = r.tx - r.x, dy = r.ty - r.y, dist = Math.hypot(dx, dy);
  const speed = 2.6;
  if (dist > 0.04) {
    const k = Math.min(1, (speed * dt) / dist);
    r.x += dx * k; r.y += dy * k; r.walking = true;
    const sdx = (dx - dy);
    if (Math.abs(sdx) > 0.02) r.face = sdx > 0 ? 1 : -1;
  } else { r.walking = false; if (!st.wander) r.face = st.face; }
  // sitting down / standing up is animated, not snapped
  const sitT = !r.walking && st.sit ? st.sit : 0;
  r.sitZ += (sitT - r.sitZ) * Math.min(1, dt * 7);
  if (r.walking && r.sitZ > 2) { r.x -= dx * Math.min(1, (speed * dt) / dist); r.y -= dy * Math.min(1, (speed * dt) / dist); } // stand up first
  // reading glasses slide on when arriving at a reading spot
  if (!r.walking && st.glasses) { if (!r.glassAt) r.glassAt = now; } else r.glassAt = 0;
}

function emitters(r, t, dt, now, v, cp, K, head) {
  const a = v.act;
  const [hx, hy] = cp; // character body centre in local coordinates
  // per-model effects: Fable throws sparks, Opus glows softly, Haiku drops petals
  if (K.lvl >= 4 && every(r, 'ember', dt, 0.09)) emit(r, { type: 'spark', x: hx + (Math.random() - 0.5) * 26, y: hy + 6 - Math.random() * 20, vx: (Math.random() - 0.5) * 8, vy: -18 - Math.random() * 18, life: 1.3, size: 1.2 + Math.random() * 1.3, color: Math.random() < 0.6 ? '#ffb347' : '#ff6a2a' });
  if (K.lvl === 3 && every(r, 'ember', dt, 0.4)) emit(r, { type: 'spark', x: hx + (Math.random() - 0.5) * 20, y: hy - 4, vy: -14, life: 1.1, size: 1.1, color: '#ff8a4a' });
  if (K.lvl === 1 && every(r, 'petal', dt, 1.6)) emit(r, { type: 'text', text: '✿', x: hx + (Math.random() - 0.5) * 16, y: hy - 18, vx: 4, vy: -8, life: 2, size: 6, color: '#ff9cc2' });
  if (a === 'celebrate' && every(r, 'conf', dt, 0.05)) emit(r, { type: 'paper', x: hx + (Math.random() - 0.5) * 30, y: hy - 30, vx: (Math.random() - 0.5) * 70, vy: -40 - Math.random() * 30, grav: 120, life: 1.6, size: Math.random() * 3, color: hsl(Math.random() * 360, 85, 65) });
  if (r.walking) return;
  if (a === 'coding' && every(r, 'g', dt, 0.28)) {
    const [mx, my] = P(0.3, 5.3, 86);
    emit(r, { type: 'text', text: v.sub === 'docs' ? ['Aa', '¶', '—', '“ ”', '§'][Math.floor(Math.random() * 5)] : GLYPHS[Math.floor(Math.random() * GLYPHS.length)], x: mx + Math.random() * 14, y: my, vx: 6 + Math.random() * 8, vy: -16 - Math.random() * 8, life: 2.4, size: 7 + Math.random() * 3, color: hsl(Math.random() * 360, 75, 72) });
  }
  if ((a === 'reading' || a === 'searching') && every(r, 'r', dt, 0.45)) {
    emit(r, { type: a === 'searching' ? 'spark' : 'text', text: 'abcxyz?'[Math.floor(Math.random() * 7)], x: hx + (Math.random() - 0.5) * 20, y: hy + 10, vx: (Math.random() - 0.5) * 6, vy: -14, life: 1.6, size: a === 'searching' ? 2.2 : 6, color: a === 'searching' ? '#fff3a0' : '#8a6c9a' });
  }
  if (a === 'research' && every(r, 'w', dt, 0.35)) {
    const [bx, by] = v.sub === 'fetch' || v.sub === 'net' ? P(2.42, 0.92, 52) : P(4.35, 0.6, 76);
    emit(r, { type: 'spark', x: bx + (Math.random() - 0.5) * 8, y: by, vx: (Math.random() - 0.3) * 10, vy: -12 - Math.random() * 10, life: 1.8, size: 2 + Math.random() * 1.5, color: Math.random() < 0.5 ? '#bfe3ff' : '#fff3a0' });
  }
  if (a === 'bash' && every(r, 'term', dt, 0.45)) {
    const [sx, sy] = P(0.95, 8.5, 78);
    const sym = { test: ['✓', '✓', '✗'], lint: ['✨'], db: ['▦'], push: ['↑'], git: ['⎇', '*'], watch: ['⏳'] }[v.sub] || ['$', '>_', '{}', '01', '|'];
    const tx = sym[Math.floor(Math.random() * sym.length)];
    emit(r, { type: 'text', text: tx, x: sx + Math.random() * 10, y: sy, vx: 4 + Math.random() * 6, vy: -14 - Math.random() * 6, life: 2, size: 7, color: tx === '✗' ? '#ff6b7a' : '#7dffa8' });
  }
  if (a === 'viewing' && every(r, 'vw', dt, 0.3)) { const [ex, ey] = P(9.3, 3.75, 34); emit(r, { type: 'spark', x: ex + (Math.random() - 0.5) * 16, y: ey - Math.random() * 16, vy: -10, life: 1.2, size: 1.8, color: hsl(Math.random() * 360, 80, 75) }); }
  if (a === 'sleep' && head && every(r, 'z', dt, 0.9)) emit(r, { type: 'text', text: 'Z', x: head[0] + 6, y: head[1], vx: 8, vy: -11, life: 2.6, size: 7 + Math.random() * 4, color: '#cfd8ff' });
  if (a === 'planning' && every(r, 'c', dt, 0.3)) emit(r, { type: 'puff', x: hx + 16, y: hy - 6, vx: (Math.random() - 0.5) * 6, vy: 8, life: 0.9, size: 1.2, color: '#ffffff' });
  if (a === 'magic' && v.sub !== 'mail' && every(r, 'm', dt, 0.12)) {
    const [px, py] = P(9.1, 0, 42), ang = Math.random() * TAU;
    emit(r, { type: 'spark', x: px + Math.cos(ang) * 6, y: py + Math.sin(ang) * 10, vx: Math.cos(ang) * 22 - 8, vy: Math.sin(ang) * 14 + 6, life: 1.4, size: 1.8 + Math.random() * 1.5, color: Math.random() < 0.5 ? '#d7b8ff' : '#9ff3ee' });
  }
  if (a === 'summon' && every(r, 'u', dt, 0.15)) {
    const ang = Math.random() * TAU, [cx, cy] = P(RUG[0] + Math.cos(ang) * 1.75, RUG[1] + Math.sin(ang) * 1.75);
    emit(r, { type: 'spark', x: cx, y: cy, vy: -20 - Math.random() * 10, life: 1.5, size: 1.6, color: '#d7b8ff' });
  }
  if (a === 'compact' && every(r, 'd', dt, 0.18)) {
    emit(r, { type: 'puff', x: hx + 18 * r.face, y: hy + 36, vx: (Math.random() - 0.5) * 20, vy: -8, life: 1.2, size: 3 + Math.random() * 3, color: '#e8d8c8' });
    if (Math.random() < 0.3) emit(r, { type: 'paper', x: hx + (Math.random() - 0.5) * 40, y: hy + 30, vx: (Math.random() - 0.5) * 20, vy: -20, grav: 30, life: 1.4, size: Math.random() * 3 });
  }
  const eff = (EFFORTS[r.data.effort] || [2, '#fff3a0']);
  if (a === 'thinking' && every(r, 'th', dt, 0.55 / eff[0])) { const ang = Math.random() * TAU; emit(r, { type: 'spark', x: hx + Math.cos(ang) * (12 + eff[0] * 3), y: hy - 14 + Math.sin(ang) * 5, vy: -6 - eff[0] * 2, life: 1 + eff[0] * 0.15, size: 1.4 + eff[0] * 0.25, color: eff[0] >= 3 ? eff[1] : '#fff3a0' }); }
}

const BUBBLE_ICON = { coding: '⌨️', reading: '📖', viewing: '🖼️', searching: '🔎', research: '🔭', planning: '📋', magic: '🔮', summon: '🐣', compact: '🧹', arrive: '👋', leave: '🌙', sleep: '💤', celebrate: '🎉' };
const BASH_ICON = { test: '🧪', push: '🛫', git: '🌿', install: '📦', deploy: '🚀', lint: '✨', build: '⚙️', db: '🗄️', look: '🗂️', script: '▶️', watch: '⏳' };
function drawBubble(r, v, x, y, t, now) {
  const a = v.act;
  let icon = BUBBLE_ICON[a];
  if (a === 'bash') icon = BASH_ICON[v.sub] || '💻';
  if (a === 'coding' && v.sub === 'docs') icon = '🪶';
  if (r.bug && now - r.bug.t0 < 3500 && a !== 'sleep') icon = '🐛';
  if (a === 'research' && (v.sub === 'fetch' || v.sub === 'net')) icon = '🌐';
  if (a === 'magic' && v.sub === 'mail') icon = '🕊️';
  const by = y - 6 + Math.sin(t * 2.5) * 1.5;
  if (a === 'thinking') {
    ctx.fillStyle = 'rgba(255,255,255,.95)';
    ctx.beginPath(); ctx.arc(x + 8, y + 12, 2, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.arc(x + 12, y + 5, 3, 0, TAU); ctx.fill();
    for (const [dx, dy, rr] of [[-8, -6, 8], [2, -10, 9], [12, -6, 8], [2, -2, 8]]) { ctx.beginPath(); ctx.arc(x + 6 + dx, by + dy - 6, rr, 0, TAU); ctx.fill(); }
    ctx.fillStyle = '#8a6c9a';
    for (let k = 0; k < 3; k++) { const p = (t * 2.5 - k * 0.3) % 1.5; ctx.globalAlpha = p < 0.75 ? 1 : 0.3; ctx.beginPath(); ctx.arc(x + 1 + k * 6, by - 13, 1.6, 0, TAU); ctx.fill(); }
    ctx.globalAlpha = 1;
    return;
  }
  if (a === 'asking') {
    const bounce = Math.abs(Math.sin(t * 5)) * 5;
    ctx.globalCompositeOperation = 'lighter'; glow(x, by - 12 - bounce, 28, '#ffcf6b', 0.5); ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#ffb340'; rrect(x - 12, by - 26 - bounce, 24, 22, 8); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x - 3, by - 5 - bounce); ctx.lineTo(x + 1, by + 2 - bounce); ctx.lineTo(x + 4, by - 5 - bounce); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '700 16px Fredoka, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(r.data.sub === 'permission' ? '!' : '?', x, by - 9 - bounce);
    return;
  }
  if (!icon) return;
  ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.strokeStyle = 'rgba(120,80,130,.25)'; ctx.lineWidth = 1;
  rrect(x - 12, by - 24, 24, 21, 8); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - 3, by - 4); ctx.lineTo(x, by + 2); ctx.lineTo(x + 3, by - 4); ctx.fill();
  ctx.font = '13px "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(icon, x, by - 13); ctx.textBaseline = 'alphabetic';
}

function drawBugAt(x, y, t) {
  ctx.fillStyle = '#2f6b2a';
  ctx.strokeStyle = '#1f3a1c'; ctx.lineWidth = 0.7;
  for (let k = -1; k <= 1; k++) { const w = Math.sin(t * 20 + k) * 1.2; ctx.beginPath(); ctx.moveTo(x + k * 2, y); ctx.lineTo(x + k * 2.6 + w, y - 3); ctx.moveTo(x + k * 2, y); ctx.lineTo(x + k * 2.6 - w, y + 3); ctx.stroke(); }
  ctx.beginPath(); ctx.ellipse(x, y, 4, 2.6, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#e0435a'; ctx.beginPath(); ctx.arc(x - 1, y - 0.5, 0.8, 0, TAU); ctx.arc(x + 1.5, y + 0.6, 0.7, 0, TAU); ctx.fill();
  ctx.fillStyle = '#1f3a1c'; ctx.beginPath(); ctx.arc(x + 4, y, 1.6, 0, TAU); ctx.fill();
}
function drawFlyer(f, now, t) {
  const k = (now - f.t0) / 2600;
  if (k >= 1) return false;
  const a = P(0.95, 8.5, 70), w = P(3.7, 0, 72), out = P(7, -4, 190);
  const e = ease(Math.min(1, k * 1.6)), e2 = ease(clamp((k - 0.62) / 0.38, 0, 1));
  const x = k < 0.62 ? lerp(a[0], w[0], e) : lerp(w[0], out[0], e2), y = k < 0.62 ? lerp(a[1], w[1], e) - Math.sin(e * Math.PI) * 30 : lerp(w[1], out[1], e2);
  ctx.save(); ctx.translate(x, y); ctx.rotate(-0.45);
  if (f.type === 'plane') {
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = 'rgba(90,80,120,.6)'; ctx.lineWidth = 0.6;
    ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(-7, -5); ctx.lineTo(-3, 0); ctx.lineTo(-7, 5); ctx.closePath(); ctx.fill(); ctx.stroke();
  } else {
    ctx.globalCompositeOperation = 'lighter'; glow(-9, 0, 9, '#ffb347', 0.8); ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#ff7a3d'; ctx.beginPath(); ctx.moveTo(-6, -2.5); ctx.lineTo(-11 - Math.random() * 3, 0); ctx.lineTo(-6, 2.5); ctx.fill();
    ctx.fillStyle = '#f2f2f7'; rrect(-6, -3, 12, 6, 3); ctx.fill();
    ctx.fillStyle = '#e0435a'; ctx.beginPath(); ctx.moveTo(6, -3); ctx.quadraticCurveTo(11, 0, 6, 3); ctx.fill();
    ctx.fillStyle = '#7fc8ff'; ctx.beginPath(); ctx.arc(1.5, 0, 1.4, 0, TAU); ctx.fill();
  }
  ctx.restore();
  return true;
}

// ───────────────────────── room details: context jar, paper pile, diff, trophies, lived-in ─────────────────────────
function decals(r) {
  const out = [[6.0, (t, now) => drawPile(r, t, now)]];
  if (r.ctxF != null) out.push([2.1, (t, now) => drawJar(r, t, now)]);
  return out;
}
// A glass jar on the bookshelf, filled as far as the context window is used; empties when the context is compacted
function drawJar(r, t, now) {
  let f = r.ctxF;
  if (r.drain) { const k = (now - r.drain.t0) / 1700; if (k >= 1) r.drain = null; else f = lerp(r.drain.from, f, ease(k)); }
  const [x, y] = P(0.45, 2.45, 100), w = 11, h = 17, top = y - h;
  ctx.fillStyle = 'rgba(220,240,255,.35)'; rrect(x - w / 2, top, w, h, 3); ctx.fill();
  const lh = (h - 3) * f, col = f < 0.5 ? '#6fdc9a' : f < 0.8 ? '#ffc44d' : '#ff6b6b';
  if (lh > 0.3) {
    ctx.save(); rrect(x - w / 2 + 1, top + 1, w - 2, h - 2, 2.4); ctx.clip();
    const ly = y - 1 - lh, wv = Math.sin(t * 3) * (r.drain ? 2 : 0.6);
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x - w / 2, y); ctx.lineTo(x - w / 2, ly + wv); ctx.quadraticCurveTo(x, ly - wv * 2, x + w / 2, ly - wv); ctx.lineTo(x + w / 2, y); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.7)';
    for (let k = 0; k < 3; k++) { const p = (t * 0.6 + k / 3) % 1; ctx.beginPath(); ctx.arc(x - 2 + k * 2, y - 2 - p * lh, 0.6, 0, TAU); ctx.fill(); }
    ctx.restore();
  }
  ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 0.8; rrect(x - w / 2, top, w, h, 3); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(x - w / 2 + 1.5, top + 3, 1.2, h - 7);
  ctx.fillStyle = T('#b07c50'); rrect(x - 3.5, top - 3, 7, 3.5, 1); ctx.fill();
  ctx.fillStyle = '#fff8e6'; ctx.fillRect(x - 4.5, y - 9.5, 9, 4.8);
  ctx.fillStyle = '#5a3a2a'; ctx.font = '600 3.6px Fredoka, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(Math.round(f * 100) + '%', x, y - 5.9);
  if (f > 0.85 || r.drain) { ctx.globalCompositeOperation = 'lighter'; glow(x, y - h / 2, 16, r.drain ? '#b8f0ff' : '#ff6b6b', 0.25 + 0.2 * Math.sin(t * 5)); ctx.globalCompositeOperation = 'source-over'; }
}
// Uncommitted changes = a pile of papers on the desk; a commit ties them into a bundle, a push flies it away
function drawPile(r, t, now) {
  const n = Math.min(14, r.data.dirty || 0); r.pileN = n;
  const sheet = (x, y, c) => { ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(x - 5.5, y); ctx.lineTo(x + 0.5, y - 3); ctx.lineTo(x + 6, y); ctx.lineTo(x, y + 3); ctx.closePath(); ctx.fill(); ctx.strokeStyle = 'rgba(120,90,70,.35)'; ctx.lineWidth = 0.4; ctx.stroke(); };
  const [x, y] = P(0.95, 4.35, 39);
  for (let i = 0; i < n; i++) sheet(x + Math.sin(i * 2.7) * 1.4, y - i * 1.05 + Math.cos(i * 1.9) * 0.4, i % 3 === 2 ? '#f1e6d0' : '#fffaf0');
  if (n) {
    const ty = y - (n - 1) * 1.05;
    ctx.strokeStyle = 'rgba(90,80,120,.55)'; ctx.lineWidth = 0.5;
    for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.moveTo(x - 3 + k * 1.2, ty - 0.6 + k * 0.9); ctx.lineTo(x + 0.6 + k * 1.2 - (k === 2 ? 1.5 : 0), ty - 2.4 + k * 0.9); ctx.stroke(); }
    if ((r.data.dirty || 0) > 14) { ctx.fillStyle = '#e0435a'; ctx.font = '700 4px Fredoka, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('+' + (r.data.dirty - 14), x + 7, ty - 3); }
  }
  const b = r.bundle;
  if (!b) return;
  const k = (now - b.t0) / 1000, up = b.gone ? Math.max(0, (now - b.gone) / 900) : 0;
  if (up > 1 || k > 120) { r.bundle = null; return; }
  const [bx, by0] = P(1.2, 4.25, 39), sq = ease(clamp(k / 0.8, 0, 1)), hh = lerp(b.n * 1.05, 4.5, sq), by = by0 - up * 46;
  ctx.save(); ctx.globalAlpha *= 1 - up;
  ctx.fillStyle = '#e9dcc0'; ctx.fillRect(bx - 5, by - hh, 10, hh);                       // the side of the stack
  sheet(bx, by - hh, '#fffaf0');
  if (sq > 0.6) {                                                                          // twine and a wax seal
    ctx.strokeStyle = '#a0703c'; ctx.lineWidth = 0.7;
    ctx.beginPath(); ctx.moveTo(bx - 3, by - hh - 1.5); ctx.lineTo(bx + 3, by - hh + 1.5); ctx.moveTo(bx + 3.2, by - hh - 1.4); ctx.lineTo(bx - 2.8, by - hh + 1.6); ctx.moveTo(bx, by - hh); ctx.lineTo(bx, by); ctx.stroke();
    ctx.fillStyle = '#d23a4e'; ctx.beginPath(); ctx.arc(bx, by - hh, 1.3, 0, TAU); ctx.fill();
  }
  ctx.restore();
}
// The monitor while editing: a file tab and the real size of the edit (+added −removed lines)
function drawDiff(r, df) {
  const el = (performance.now() - r.recvAt) / 1000, F = '500 2.9px JetBrains Mono, monospace';
  ctx.fillStyle = '#26304f'; ctx.fillRect(2, 75.5, 28, 4.5);
  ctx.fillStyle = '#18203a'; ctx.fillRect(2.8, 75.8, Math.min(22, 4 + df.file.length * 1.75), 4.2);
  ptext(df.file.slice(0, 12), 3.8, 76.8, F, '#cfe0ff');
  const rows = [];
  for (let i = 0; i < Math.min(df.del, 3); i++) rows.push(0);
  for (let i = 0; i < Math.min(df.add, 5 - rows.length + 2); i++) rows.push(1);
  const n = Math.min(rows.length, 1 + Math.floor(el * 5));
  for (let i = 0; i < n; i++) {
    const y = 70.5 - i * 3.6, add = rows[i], [w, ind] = r.codeW[(i * 3 + (r.seq | 0)) % r.codeW.length];
    ctx.fillStyle = add ? 'rgba(70,200,120,.25)' : 'rgba(240,90,100,.25)'; ctx.fillRect(2, y - 0.9, 28, 3.2);
    ptext(add ? '+' : '−', 2.6, y - 0.1, F, add ? '#5be08a' : '#ff6b7a');
    ctx.fillStyle = add ? 'rgba(160,255,190,.85)' : 'rgba(255,170,175,.8)'; ctx.fillRect(5.5 + ind, y + 0.1, Math.min(w, 22 - ind), 1.4);
  }
  ptext('+' + df.add, 3.5, 50.5, '700 3.3px JetBrains Mono, monospace', '#5be08a');
  ptext('−' + df.del, 14, 50.5, '700 3.3px JetBrains Mono, monospace', '#ff6b7a');
}
// Project milestones, kept across sessions by the server
const TROPHIES = [
  ['deploys', 1, '🚀', 'First deploy'], ['pushes', 1, '🛫', 'First push'], ['commits', 20, '📦', '20 commits'], ['tests', 25, '🧪', '25 test runs'],
  ['lines', 1000, '✍️', '1,000 lines written'], ['tasks', 50, '🏆', '50 finished tasks'], ['activeMs', 36e6, '⏳', '10 hours of work'],
];
const earned = (r) => { const p = r.data.proj || {}; return TROPHIES.filter(([k, n]) => (p[k] || 0) >= n); };
const livedLevel = (r) => { const h = ((r.data.proj || {}).activeMs || 0) / 3.6e6; return [1, 4, 12, 30].filter((x) => h >= x).length; };
function wallTrophies(r) {                                             // a shelf above the retro terminal (left wall)
  const list = earned(r);
  if (!list.length) return;
  const u0 = 12, w = list.length * 9 + 6;
  ctx.fillStyle = T('#8a5a35'); ctx.fillRect(u0, 89, w, 3);
  ctx.fillStyle = T('#6d4b37'); ctx.fillRect(u0 + 3, 84, 1.5, 5); ctx.fillRect(u0 + w - 4.5, 84, 1.5, 5);
  list.forEach(([, , ic], i) => {
    const u = u0 + 7.5 + i * 9;
    ctx.fillStyle = T('#c8962e'); ctx.fillRect(u - 2.4, 92, 4.8, 1.3); ctx.fillRect(u - 0.6, 93.2, 1.2, 2.2);
    ctx.fillStyle = T('#f0c040'); ctx.beginPath(); ctx.moveTo(u - 3, 100); ctx.lineTo(u + 3, 100); ctx.quadraticCurveTo(u + 3, 95.4, u, 95.4); ctx.quadraticCurveTo(u - 3, 95.4, u - 3, 100); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(u - 2, 97, 0.9, 2.5);
    ptext(ic, u, 101.5, '5.5px "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif', '#000', 'center');
  });
}
function livedLeft(r) {                                                // ≥ 4 h: bunting along the top of the left wall
  if (livedLevel(r) < 2) return;
  const cols = ['#ff8fab', '#ffd36b', '#8fd3ff', '#9be29b', '#c3a6ff'];
  ctx.strokeStyle = T('#7a5240'); ctx.lineWidth = 0.6; ctx.beginPath();
  for (let u = 0; u <= N * 16; u += 4) ctx.lineTo(u, 113 - Math.sin((u % 64) / 64 * Math.PI) * 4); ctx.stroke();
  for (let u = 6, i = 0; u < N * 16 - 4; u += 9, i++) { const z = 113 - Math.sin((u % 64) / 64 * Math.PI) * 4; ctx.fillStyle = T(cols[i % cols.length]); ctx.beginPath(); ctx.moveTo(u - 3, z); ctx.lineTo(u + 3, z); ctx.lineTo(u, z - 6); ctx.fill(); }
}
function livedRight(r) {                                               // ≥ 1 h: a framed photo; ≥ 12 h: fairy lights
  const L = livedLevel(r);
  if (L >= 1) {
    const u = 167, z = 64;
    ctx.fillStyle = T('#a0703c'); ctx.fillRect(u - 1.5, z - 1.5, 21, 27);
    ctx.fillStyle = T('#fff3e0'); ctx.fillRect(u, z, 18, 24);
    ctx.fillStyle = T('#bfe3ff'); ctx.fillRect(u + 2, z + 8, 14, 14);
    ctx.fillStyle = T('#8fd16b'); ctx.fillRect(u + 2, z + 8, 14, 4);
    ctx.fillStyle = T('#d97757'); ctx.fillRect(u + 5, z + 11, 8, 5); ctx.fillRect(u + 4, z + 13, 10, 2); // a tiny Clawd in the photo
    ctx.fillStyle = '#1a0f24'; ctx.fillRect(u + 6.5, z + 14, 1, 1.2); ctx.fillRect(u + 10.5, z + 14, 1, 1.2);
    ctx.fillStyle = T('#d97757'); ctx.fillRect(u + 6, z + 10, 1, 1); ctx.fillRect(u + 8, z + 10, 1, 1); ctx.fillRect(u + 10, z + 10, 1, 1); ctx.fillRect(u + 12, z + 10, 1, 1);
  }
  if (L >= 3) {
    const cols = ['#ffd36b', '#ff8fab', '#8fd3ff', '#9be29b'];
    ctx.strokeStyle = 'rgba(60,50,70,.6)'; ctx.lineWidth = 0.5; ctx.beginPath();
    for (let u = 0; u <= N * 16; u += 4) ctx.lineTo(u, 112 - Math.sin((u % 48) / 48 * Math.PI) * 3); ctx.stroke();
    for (let u = 5, i = 0; u < N * 16; u += 8, i++) {
      const z = 111 - Math.sin((u % 48) / 48 * Math.PI) * 3;
      if (NIGHT > 0.3) { ctx.globalCompositeOperation = 'lighter'; glow(u, z, 6, cols[i % 4], 0.5 * NIGHT); ctx.globalCompositeOperation = 'source-over'; }
      ctx.fillStyle = cols[i % 4]; ctx.beginPath(); ctx.arc(u, z, 1.3, 0, TAU); ctx.fill();
    }
  }
}
// /model switch: Claude glows, spins in a ring of stars and grows into its new look
function drawMorph(r, now, mx, my, head, cs) {
  const k = (now - r.morph.t0) / 1800;
  if (k >= 1) { r.morph = null; return; }
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glow(mx, my, 80, '#fff6d0', 0.85 * Math.sin(Math.PI * clamp(k * 1.6, 0, 1)));
  for (let i = 0; i < 10; i++) { const a = i * TAU / 10 + k * 7, rr = 34 * (1 - k * 0.5); star4(mx + Math.cos(a) * rr, my + Math.sin(a) * rr * 0.5, 2.5 + 1.5 * Math.sin(k * 9 + i), '#ffe9a0', 1 - k); }
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha *= clamp(1.6 - k * 1.6, 0, 1);
  const ty = head[1] - 22 - k * 16;
  ctx.font = '700 10px Fredoka, sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(60,30,80,.75)';
  ctx.strokeText('✨ ' + r.morph.to, mx, ty); ctx.fillStyle = '#fff'; ctx.fillText('✨ ' + r.morph.to, mx, ty);
  ctx.restore();
}

// ───────────────────────── cached static layer of an island ─────────────────────────
// The island, floor and walls hardly ever change, so they're drawn once into an offscreen canvas at the exact
// device scale – only the part that's on screen, plus a margin – and blitted every frame. It's redrawn when the
// scale settles on a new value, the view leaves the cached part, or something in it changes (night, season, tasks…).
const ROOM_BOUNDS = [-345, -400, 345, 560];                           // x0, y0, x1, y1 in room units (tree canopy … roots)
function staticLayer(r, v, cached) {
  if (params.has('nocache')) return false;
  const m = ctx.getTransform(), sc = m.a;
  if (Math.abs(m.b) > 1e-6 || Math.abs(m.c) > 1e-6 || !(sc > 0)) return false;
  const [bx0, by0, bx1, by1] = ROOM_BOUNDS;
  const x0 = Math.max(bx0, -m.e / sc), y0 = Math.max(by0, -m.f / sc), x1 = Math.min(bx1, (cv.width - m.e) / sc), y1 = Math.min(by1, (cv.height - m.f) / sc);
  if (x1 <= x0 || y1 <= y0) return true;                              // off screen: nothing to draw
  const key = [r.theme, SEASON, Math.round(NIGHT * 40), Math.round(HOUR * 10), r.dark < 0.9, JSON.stringify(v.todos.map((x) => [x.status, x.text])), livedLevel(r), earned(r).length, v.act, v.sub, (r.data.kids || []).length, cached.map((it) => it[0]).join()].join('|');
  const settled = Math.abs(sc - (r.lastSc || 0)) < sc * 0.002; r.lastSc = sc;
  let c = r.bg;
  const covers = c && c.key === key && c.x0 <= x0 && c.y0 <= y0 && c.x1 >= x1 && c.y1 >= y1, ratio = c ? sc / c.sc : 0;
  let exact = covers && Math.abs(ratio - 1) < 0.004;
  if (!exact && !(covers && !settled && ratio > 0.4 && ratio < 1.25)) {
    if (!settled) return false;                                      // still zooming: draw directly until it settles
    const mx = (x1 - x0) * 0.12, my = (y1 - y0) * 0.12;
    const cx0 = Math.max(bx0, x0 - mx), cy0 = Math.max(by0, y0 - my), cx1 = Math.min(bx1, x1 + mx), cy1 = Math.min(by1, y1 + my);
    const w = Math.ceil((cx1 - cx0) * sc), h = Math.ceil((cy1 - cy0) * sc);
    if (w * h > 14e6) return false;
    const canvas = (c && c.canvas) || document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const g = canvas.getContext('2d'); g.setTransform(sc, 0, 0, sc, -cx0 * sc, -cy0 * sc);
    const main = ctx; ctx = g; PASS = 'bg';
    try { drawIsland(r, 0); drawFloor(r, 0, v); drawWalls(r, 0, v); PASS = 'all'; for (const [, fn] of cached) fn(); } finally { ctx = main; PASS = 'all'; }
    c = r.bg = { canvas, key, sc, x0: cx0, y0: cy0, x1: cx1, y1: cy1 };
    exact = true; stats.rebuilds++;
  }
  ctx.save();
  if (exact) { ctx.setTransform(1, 0, 0, 1, Math.round(m.e + c.x0 * sc), Math.round(m.f + c.y0 * sc)); ctx.drawImage(c.canvas, 0, 0); }
  else ctx.drawImage(c.canvas, c.x0, c.y0, c.x1 - c.x0, c.y1 - c.y0); // scale still changing: stretch the old one for a moment
  ctx.restore();
  return true;
}
const stats = { rebuilds: 0 };

function drawRoom(r, t, dt, now) {
  const s = r.data;
  const a = r.vact;
  const v = {
    act: a, sub: s.sub, todos: s.todos || [],
    summonGlow: clamp((a === 'summon' ? 1 : 0) + Math.min((s.subagents || 0) + (s.kids || []).length, 1) * 0.7, 0, 1),
    portal: a === 'magic' ? 1 : (s.counts && s.counts.tools ? 0.15 : 0.05),
  };
  const st = stationFor(a, s.sub);
  const atStation = !r.walking && !st.wander;
  const inBed = atStation && !!st.bed;
  updateCat(r, dt, now, a, inBed);
  syncKids(r, now);
  for (const k of r.kids.values()) updateKid(k, t, dt, r);
  let items = furniture(r, t, v);
  // Static furniture behind everything that moves goes into the island's cached layer too
  let front = r.x + r.y;
  for (const k of r.kids.values()) front = Math.min(front, k.x + k.y);
  for (const [d, , live] of items) if (live) front = Math.min(front, d);
  const cached = items.filter(([d, , live]) => !live && (d < front || d >= 30)); // 30 = the island's front edge, never overlapped
  const fromCache = staticLayer(r, v, cached);
  if (fromCache) { PASS = 'fg'; items = items.filter((it) => !cached.includes(it)); } // the static part came from the cache
  drawIsland(r, t);
  drawFloor(r, t, v);
  drawWalls(r, t, v);
  PASS = 'all';
  // live things sitting on furniture (context jar, paper pile): drawn right away if their furniture is cached, else with it
  for (const [d, fn] of decals(r)) { if (fromCache && cached.some((it) => it[0] === d)) fn(t, now); else items.push([d + 0.001, () => fn(t, now), true]); }

  const [cx, cy] = inBed ? P(10.87, 7.95, 17) : P(r.x, r.y, r.sitZ);
  const waking = now < r.wakeUntil, oops = r.bug && now - r.bug.t0 < 1600;
  const pose = waking ? 'stretch' : r.walking ? 'walk' : oops ? 'scratch' : (a === 'thinking' && now < r.letterUntil ? 'letter' : st.pose);
  const K = tierOf(s.model), cs = CS * K.size;
  const charObj = {
    t: t + r.phase, tier: K, seed: r.phase, busy: !['sleep', 'thinking', 'asking', 'arrive', 'leave', 'lounge', 'celebrate'].includes(a) && !r.walking,
    face: inBed ? 1 : r.face, walking: r.walking, pose, sit: r.sitZ > 3 || inBed, glasses: !r.walking && st.glasses && !waking, glassK: r.glassAt ? clamp((now - r.glassAt) / 450, 0, 1) : 1,
    jolt: r.bug ? Math.max(0, 1 - (now - r.bug.t0) / 350) : 0,
    sleep: a === 'sleep' && inBed, mouth: a === 'asking' || (waking && (now - r.wakeUntil) > -1300 && (now - r.wakeUntil) < -500) ? 'o' : '', lookUp: a === 'thinking' || a === 'research',
    alpha: a === 'leave' ? clamp(1 - (now - r.vsince - 2500) / 2500, 0, 1) : 1,
  };
  items.push([r.x + r.y + 0.05, () => {
    ctx.save(); ctx.translate(cx, cy);
    if (inBed) ctx.scale(CS * 0.95, CS * 0.8); else ctx.scale(cs, cs); // in bed: tucked under the duvet up to the eyes
    if (r.morph) { const p = 1 + 0.2 * Math.sin(Math.PI * clamp((now - r.morph.t0) / 1200, 0, 1)); ctx.scale(p, p); }
    drawClaude(charObj); ctx.restore();
  }]);

  // little Claudes = running subagents
  const kidBubbles = [];
  for (const k of r.kids.values()) {
    const [kx, ky] = P(k.x, k.y);
    const ks = CS * KID.size;
    const kpose = k.walking || !k.st ? 'walk' : k.st.pose;
    const kalpha = k.gone ? clamp(1 - (now - k.gone) / 500, 0, 1) : clamp((now - k.born) / 400, 0, 1);
    items.push([k.x + k.y + 0.04, () => {
      ctx.save(); ctx.translate(kx, ky); ctx.scale(ks, ks);
      drawClaude({ t: t + k.phase, tier: KID, seed: k.phase, busy: true, face: k.face, walking: k.walking, pose: k.ret ? 'book' : kpose, sit: false, glasses: false, sleep: false, mouth: '', alpha: kalpha });
      if (k.ret && !k.gone) { // the result scroll, held up high
        const by = gy(-2.2) + Math.sin(t * 9) * 0.8;
        ctx.fillStyle = '#fff3d6'; ctx.fillRect(-9, by, 18, 7); ctx.fillStyle = '#d9b77a'; ctx.fillRect(-11, by - 1, 3, 9); ctx.fillRect(8, by - 1, 3, 9);
        ctx.fillStyle = 'rgba(120,80,60,.6)'; ctx.fillRect(-6, by + 2, 11, 0.9); ctx.fillRect(-6, by + 4.2, 8, 0.9);
        ctx.fillStyle = '#e0435a'; ctx.beginPath(); ctx.arc(0, by + 7.5, 1.8, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }]);
    if (!k.walking && !k.ret && k.data && k.data.icon && !k.gone) kidBubbles.push([kx, ky - 5 * PH * ks - 6, k.data.act === 'bash' ? (BASH_ICON[k.data.sub] || '💻') : k.data.icon]);
  }
  items.sort((p, q) => p[0] - q[0]);
  for (const [, fn] of items) fn();

  // lights off while sleeping in bed
  r.dark += ((a === 'sleep' && inBed ? 1 : 0) - r.dark) * Math.min(1, dt * 1.4);
  if (r.dark > 0.01) poly([P(-0.4, -0.4, WH + 6), P(N, -0.4, WH + 6), P(N, -0.4, 0), P(N, N, 0), P(-0.4, N, 0), P(-0.4, N, WH + 6)], `rgba(12,10,46,${0.6 * r.dark})`);

  // lights (additive)
  ctx.globalCompositeOperation = 'lighter';
  const lit = 1 - 0.9 * r.dark, lamp = (0.18 + 0.5 * NIGHT) * lit;
  const [lx, ly] = P(9.6, 9.25, 30); glow(lx, ly, 70, '#ffc874', lamp * (a === 'lounge' ? 1 : 0.6));
  const [sx, sy] = P(0, 1.6, 86); glow(sx, sy, 45, '#ffd890', lamp * 0.7);
  const [mx, my] = P(0.4, 5.3, 64); glow(mx, my, 40, '#7fc8ff', (a === 'coding' ? 0.45 : 0.12) * lit);
  const [tx2, ty2] = P(0.98, 8.5, 56); glow(tx2, ty2, 34, '#5dff9a', (a === 'bash' ? 0.4 : 0.08) * lit);
  const [qx, qy] = P(9.1, 0, 40); glow(qx, qy, 50, '#b48cff', 0.15 + v.portal * 0.4);
  if (r.dark > 0.01) { const [wx, wy] = P(3.7, 0, 70); glow(wx, wy, 46, '#9fb4ff', 0.3 * r.dark); const [bx, by] = P(10.85, 7.4, 24); glow(bx, by, 40, '#8fa0ff', 0.14 * r.dark); }
  for (const [x, y] of [[-M + 0.35, N + M - 0.35], [N + M - 0.35, N + M - 0.35], [N + M - 0.35, -M + 0.35]]) { const [gx, gy] = P(x, y, 29); glow(gx, gy, 22, '#ffd36b', 0.1 + 0.3 * NIGHT); }
  ctx.globalCompositeOperation = 'source-over';

  // bug on error
  if (r.bug) {
    const k = (now - r.bug.t0) / 1000;
    if (k > 4) r.bug = null;
    else { const ang = k * 2.4; const [bx, by] = P(r.x + Math.cos(ang) * 0.75, r.y + Math.sin(ang) * 0.75); ctx.globalAlpha = clamp(4 - k, 0, 1); drawBugAt(bx, by, t); ctx.globalAlpha = 1; }
  }

  // effects, bubble, dove, paper plane/rocket
  const head = inBed ? [cx + 14, cy - charTop(K) * CS * 0.8 - 2] : [cx, cy - (charTop(K) + (K.lvl >= 4 && !charObj.sit ? 7 : 0) + 4) * cs - (pose === 'cheer' ? 6 : 0)];
  if (r.morph) drawMorph(r, now, cx, cy - 22 * cs, head, cs);
  emitters(r, t, dt, now, v, [cx, cy - 13 * cs], K, head);
  drawParticles(r, dt);
  r.flyers = r.flyers.filter((f) => drawFlyer(f, now, t));
  if (!r.walking || a === 'asking') drawBubble(r, v, head[0], head[1], t, now);
  if (a !== 'leave' && a !== 'sleep') drawEffortGauge(head[0] + 16, head[1] - 4, s.effort, t, a === 'thinking');
  for (const [bx, by, ic] of kidBubbles) {
    ctx.fillStyle = 'rgba(255,255,255,.92)'; rrect(bx - 7, by - 13, 14, 12, 5); ctx.fill();
    ctx.font = '8px "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(ic, bx, by - 7); ctx.textBaseline = 'alphabetic';
  }
  if (r.bird) {
    const b = r.bird, k = (now - b.t0) / 1000;
    const win = P(3.7, 0, 72), hand = [cx + 12 * cs * r.face, cy - 30 * cs];
    let x, y, flip = false;
    if (k < 1.3) { const e = ease(k / 1.3); x = lerp(win[0], hand[0], e); y = lerp(win[1], hand[1], e) - Math.sin(e * Math.PI) * 30; flip = hand[0] < win[0]; }
    else if (k < 1.9) { x = hand[0]; y = hand[1] - 10 + Math.sin(k * 10) * 2; }
    else if (k < 3.2) { const e = ease((k - 1.9) / 1.3); x = lerp(hand[0], win[0] + 80, e); y = lerp(hand[1] - 10, win[1] - 90, e); }
    else { r.bird = null; }
    if (r.bird) {
      drawBird(x, y, t, flip);
      if (k < 1.3) { ctx.fillStyle = '#fffaf0'; ctx.fillRect(x - 3, y + 3, 7, 5); ctx.fillStyle = '#e0435a'; ctx.fillRect(x, y + 5, 1.5, 1.5); }
    }
  }
}

// ───────────────────────── data: server or demo ─────────────────────────
const rooms = new Map();
let serverSessions = [], demoSessions = [], demo = false, connected = false, focusKey = null;
const sessionsNow = () => (demo ? demoSessions : serverSessions);

function sync(now) {
  const list = sessionsNow();
  const seen = new Set();
  for (const s of list) {
    seen.add(s.key);
    let r = rooms.get(s.key);
    if (!r) { r = createRoom(s); rooms.set(s.key, r); r.born = now; for (let k = 0; k < 18; k++) emit(r, { type: 'spark', x: P(r.x, r.y)[0] + (Math.random() - 0.5) * 30, y: P(r.x, r.y)[1] - 20 - Math.random() * 30, vx: (Math.random() - 0.5) * 40, vy: -Math.random() * 30, life: 1.2, size: 2.5, color: '#fff3a0' }); }
    r.data = s;
    const ml = s.model && s.model.label;                               // /model switch → a little transformation
    if (ml && r.modelLabel && ml !== r.modelLabel) r.morph = { t0: now, to: ml };
    if (ml) r.modelLabel = ml;
    if (params.has('morph') && !r.morphTried && now - r.born > 300) { r.morphTried = 1; r.morph = { t0: now, to: ml || 'Claude' }; } // ?morph – for screenshots
    if (s.commitAt !== r.commitAt) { if (r.commitAt !== undefined && s.commitAt) r.bundle = { t0: now, n: Math.max(3, r.pileN || 3) }; r.commitAt = s.commitAt; }
    if (s.pushAt !== r.pushAt) { if (r.pushAt !== undefined && s.pushAt && r.bundle) r.bundle.gone = now + 700; r.pushAt = s.pushAt; }
    const cf = s.ctx && s.ctx.max ? clamp(s.ctx.used / s.ctx.max, 0, 1) : null;
    if (cf != null && r.ctxF != null && cf < r.ctxF - 0.12) r.drain = { t0: now, from: r.ctxF }; // compacted: the jar empties
    r.ctxF = cf;
    if (r.replay && now < r.replay.until) r.data = { ...s, act: r.replay.act, sub: r.replay.sub, phase: 'pre', icon: '⏪', text: 'Replay · ' + fmtTime(r.replay.t), detail: r.replay.label };
    else r.replay = null;
    if (s.err && s.err !== r.lastErr) { if (r.lastErr || r.seq >= 0) r.bug = { t0: now }; r.lastErr = s.err; }
    if (s.seq !== r.seq) {
      const prevAct = r.lastAct;
      r.seq = s.seq; r.recvAt = now; r.lastAct = s.act;
      if (s.act === 'thinking' && s.sub === 'prompt' && prevAct !== undefined) { r.bird = { t0: now }; r.letterUntil = now + 4500; }
      if (s.act === 'magic' && s.sub === 'mail') { r.bird = { t0: now - 1900 }; r.bridgeDove = now; }
      if (s.act === 'bash' && s.phase === 'pre' && (s.sub === 'push' || s.sub === 'deploy') && prevAct !== undefined) r.flyers.push({ type: s.sub === 'push' ? 'plane' : 'rocket', t0: now + 900 });
    }
  }
  for (const [k, r] of rooms) {
    if (!seen.has(k)) { if (!r.gone) r.gone = now; if (now - r.gone > 800) rooms.delete(k); }
    else r.gone = 0;
  }
  if (focusKey && !rooms.has(focusKey)) focusKey = null;
}

function connect() {
  if (location.protocol === 'file:') { setConn(false); return; }
  const es = new EventSource('events');
  let build = null;
  es.onmessage = (e) => {
    try {
      const d = JSON.parse(e.data);
      if (build && d.build && d.build !== build) { location.reload(); return; }
      build = build || d.build;
      serverSessions = d.sessions; setConn(true); warmUp();
    } catch {}
  };
  es.onerror = () => setConn(false);
}
function setConn(ok) {
  connected = ok;
  document.getElementById('conn-state').textContent = ok ? 'Server is running and listening to your terminals ✓' : 'Server is not running – start it with node server.js (or try the ✨ Demo).';
}

// Demo: made-up agents switching between activities.
const DEMO_STEPS = [
  ['coding', 'edit', '✏️', 'Editing code', 'src/components/Cart.tsx'], ['coding', 'docs', '🪶', 'Writing docs', 'README.md'],
  ['reading', '', '📖', 'Reading a file', 'src/api/routes.ts'], ['searching', 'grep', '🔎', 'Searching the code', 'useEffect\\('],
  ['viewing', '', '🖼️', 'Looking at an image / PDF', 'mockup.png'],
  ['research', 'search', '🔭', 'Researching the web', 'best practices for SSE in Node'], ['research', 'fetch', '🌐', 'Reading a web page', 'developer.mozilla.org'],
  ['bash', 'test', '🧪', 'Running tests', 'npm test'], ['bash', 'git', '🌿', 'Working with git', 'git commit -m "fix"'],
  ['bash', 'push', '🛫', 'Pushing to git', 'git push'], ['bash', 'deploy', '🚀', 'Deploying', 'vercel deploy'],
  ['bash', 'install', '📦', 'Installing packages', 'npm install zod'], ['bash', 'build', '⚙️', 'Building the project', 'npm run build'],
  ['bash', 'db', '🗄️', 'Working with the database', 'psql -c "select…"'], ['bash', 'lint', '✨', 'Tidying code (lint/format)', 'ruff check .'],
  ['bash', 'watch', '⏳', 'Watching a background job', 'model training'], ['bash', 'script', '▶️', 'Running a script', 'python train.py'],
  ['planning', 'todo', '📋', 'Planning tasks', ''], ['magic', 'mcp', '🔮', 'Casting MCP magic: github', 'create_pull_request'],
  ['summon', '', '🐣', 'Sending out a little Claude (subagent)', 'Explore the API endpoints'], ['asking', 'question', '❓', 'Asking you a question', 'Which database do you want to use?'],
  ['thinking', 'prompt', '💌', 'Got a task from you', 'Add discount coupons to the cart'], ['compact', '', '🧹', 'Tidying up memory (compacting)', ''],
  ['idle', 'done', '💤', 'Done – going to sleep', ''], ['magic', 'mail', '🕊️', 'Messaging another agent', 'tester'],
];
const DEMO_TODOS = ['Design the schema', 'Add an API endpoint', 'Write tests', 'Fix the cart', 'Update README', 'Deploy to staging'];
function demoTick(now) {
  for (const s of demoSessions) {
    if (!s._tlAt || now - s._tlAt > 1000) { s._tlAt = now; s.tl = tlSummary(s._segs, s._errs, s.startedAt, Date.now()); }
    if (params.get('act')) { if (s.act !== params.get('act') || (params.get('sub') && s.sub !== params.get('sub'))) { const st = DEMO_STEPS.find((x) => x[0] === params.get('act') && (!params.get('sub') || x[1] === params.get('sub'))); [s.act, s.sub, s.icon, s.text, s.detail] = st; s.seq++; } if (params.get('kids')) { s.subagents = +params.get('kids'); if (!s.kids.length) s.kids = ['reading', 'searching', 'bash', 'coding'].slice(0, s.subagents).map((a, i) => { const ks = DEMO_STEPS.find((x) => x[0] === a); return { id: 'k' + i, act: ks[0], sub: ks[1], icon: ks[2], text: ks[3], detail: ks[4] }; }); } continue; }
    if (now < s._next) continue;
    s._next = now + 2600 + Math.random() * 3500;
    if (s.phase === 'pre' && Math.random() < 0.3) { s.phase = 'post'; s.seq++; continue; }
    const st = DEMO_STEPS[Math.floor(Math.random() * DEMO_STEPS.length)];
    [s.act, s.sub, s.icon, s.text, s.detail] = st;
    s.phase = 'pre'; s.seq++; s.lastAt = Date.now(); s.counts.tools++;
    if (st[0] === 'coding') { s.counts.edits++; s.files++; s.dirty = Math.min(20, (s.dirty || 0) + (Math.random() < 0.5 ? 1 : 0)); s.diff = { file: String(st[4]).split('/').pop(), add: 1 + Math.floor(Math.random() * 14), del: Math.floor(Math.random() * 6), at: Date.now() }; }
    if (st[0] === 'bash' && st[1] === 'git') { s.commitAt = Date.now(); s.dirty = 0; }
    if (st[0] === 'bash' && st[1] === 'push') s.pushAt = Date.now();
    s.ctx.used += 8000 + Math.random() * 30000; if (s.ctx.used > 0.93 * s.ctx.max) s.ctx.used = 0.18 * s.ctx.max; // auto-compact
    if (st[0] === 'summon') { s.subagents = Math.min(4, s.subagents + 1 + Math.floor(Math.random() * 2)); }
    else if (Math.random() < 0.2 || st[0] === 'idle') { s.subagents = 0; }
    s.kids = Array.from({ length: s.subagents }, (_, i) => {
      const old = (s.kids || [])[i];
      if (old && Math.random() < 0.6) return old;
      const ks = DEMO_STEPS.filter((x) => ['reading', 'searching', 'coding', 'bash', 'research', 'viewing'].includes(x[0]))[Math.floor(Math.random() * 13)];
      return { id: 'demo-kid-' + i + '-' + s.seq, act: ks[0], sub: ks[1], icon: ks[2], text: ks[3], detail: ks[4] };
    });
    if (Math.random() < 0.08 && st[0] !== 'idle') s.err = Date.now();
    if (st[0] === 'planning') { const done = Math.floor(Math.random() * 4); s.todos = DEMO_TODOS.map((x, i) => ({ text: x, status: i < done ? 'completed' : i === done ? 'in_progress' : 'pending' })); }
    s._segs.push([Date.now(), st[0]]); if (s.err === Date.now()) s._errs.push(Date.now());
    s.history.unshift({ t: Date.now(), icon: st[2], text: st[4] ? `${st[3]}: ${st[4]}` : st[3] });
    s.history.length = Math.min(s.history.length, 8);
  }
}
function startDemo() {
  const names = ['eshop-frontend', 'ml-pipeline', 'thesis', 'api-server'].slice(0, clamp(+params.get('demo') || 4, 1, 4));
  const now = performance.now();
  const fakePast = (start) => { // a believable history: bursts of work, thinking in between, a nap or two
    const segs = [[start, 'arrive']], errs = []; let t = start + 20000;
    const pool = ['coding', 'coding', 'coding', 'reading', 'searching', 'bash', 'bash', 'research', 'planning', 'thinking', 'thinking', 'magic', 'summon', 'asking', 'viewing'];
    while (t < Date.now() - 5000) { const a = Math.random() < 0.06 ? 'idle' : pool[Math.floor(Math.random() * pool.length)]; segs.push([t, a]); if (a === 'bash' && Math.random() < 0.25) errs.push(t + 5000); t += (a === 'idle' ? 90000 : 8000) + Math.random() * 40000; }
    return [segs, errs];
  };
  demoSessions = names.map((p, i) => {
    const st = DEMO_STEPS[(i * 5) % DEMO_STEPS.length];
    let model = [{ family: 'fable', label: 'Fable 5.2' }, { family: 'opus', label: 'Opus 5.5' }, { family: 'sonnet', label: 'Sonnet 5.5' }, { family: 'haiku', label: 'Haiku 5.5' }][i];
    if (params.get('model')) model = { family: params.get('model'), label: params.get('model') }; // ?model=opus – for testing
    const effort = params.get('effort') || ['max', 'high', 'medium', 'low'][i];
    return { key: 'demo:' + p, project: p, model, effort, cwd: '~/projects/' + p, startedAt: Date.now() - (i + 1) * 7.3e5, lastAt: Date.now(), seq: 1, act: st[0], sub: st[1], icon: st[2], text: st[3], detail: st[4], phase: 'pre', todos: [], subagents: i === 2 ? 2 : 0, kids: i === 2 ? [{ id: 'dk1', act: 'reading', sub: '', icon: '📖', text: 'Reading a file', detail: 'data/loader.py' }, { id: 'dk2', act: 'searching', sub: 'grep', icon: '🔎', text: 'Searching the code', detail: 'def train' }] : [], helper: '', err: 0, ending: false, counts: { tools: 12 + i * 9, edits: 4 + i, reads: 6, searches: 3, web: i, bash: 2, agents: i === 2 ? 2 : 0, prompts: 1 }, files: 5 + i * 2, done: [5, 3, 1, 0][i], ...(() => { const [a, b] = fakePast(Date.now() - (i + 1) * 7.3e5); return { _segs: a, _errs: b }; })(), history: [{ t: Date.now(), icon: st[2], text: st[3] }], _next: now + 1500 + i * 900 };
  });
  demoSessions.forEach((s, i) => Object.assign(s, {
    ctx: { used: [0.62, 0.35, 0.88, 0.15][i] * 1e6, max: 1e6 }, dirty: [4, 9, 0, 13][i], commitAt: 0, pushAt: 0,
    diff: { file: 'Cart.tsx', add: 12, del: 3, at: Date.now() },
    proj: [{ activeMs: 42 * 3.6e6, deploys: 3, pushes: 12, commits: 40, tests: 80, lines: 5200, tasks: 120 }, { activeMs: 13 * 3.6e6, pushes: 4, commits: 9, tests: 30, lines: 1300, tasks: 30 }, { activeMs: 4.5 * 3.6e6, pushes: 1, commits: 2, lines: 400, tasks: 6 }, { activeMs: 0.3 * 3.6e6, tasks: 1 }][i],
  }));
}

// ───────────────────────── layout and cards ─────────────────────────
const LW = 470, LTOP = -190, CARD_Y = 296, LH = 690;
function layout(list) {
  const top = 70, availW = W - 20, availH = H - top - 10;
  const n = list.length;
  let best = { s: 0, cols: 1, rows: 1 };
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols), s = Math.min(availW / cols / LW, availH / rows / LH);
    if (s > best.s) best = { s, cols, rows };
  }
  const s = Math.min(best.s, 1.75);
  const cellW = availW / best.cols, cellH = availH / best.rows;
  return list.map((r, i) => {
    const col = i % best.cols, row = Math.floor(i / best.cols);
    const itemsInRow = Math.min(best.cols, n - row * best.cols);
    const offX = (availW - itemsInRow * cellW) / 2;
    const cx = 10 + offX + cellW * (col + 0.5);
    const cyTop = top + cellH * row + (cellH - LH * s) / 2;
    return { r, s, x: cx, y: cyTop - LTOP * s, cell: [cx - cellW / 2, top + cellH * row, cellW, cellH] };
  });
}

// Colours of activities on the session timeline
const TL_COL = { coding: '#ff9a4a', reading: '#7cc4f5', viewing: '#c79bff', searching: '#ffcf4a', research: '#4fc3b5', bash: '#4cc97a', planning: '#f28fb0', magic: '#a77bff', summon: '#ffb3c7', asking: '#ff5a6a', thinking: '#d6cfe6', compact: '#c9a27e', idle: '#4a4670', arrive: '#e8dfcf', leave: '#4a4670' };
const TL_ICON = { coding: '✏️', reading: '📖', viewing: '🖼️', searching: '🔎', research: '🔭', bash: '💻', planning: '📋', magic: '🔮', summon: '🐣', asking: '🔔', thinking: '💭', compact: '🧹', idle: '💤', arrive: '👋', leave: '🌙' };
const TL_NAME = { coding: 'coding', reading: 'reading', viewing: 'images', searching: 'searching', research: 'research', bash: 'terminal', planning: 'planning', magic: 'MCP/skills', summon: 'subagents', asking: 'waiting for you', thinking: 'thinking', compact: 'compacting', idle: 'asleep', arrive: 'arriving', leave: 'leaving' };
// Same as the server's squeeze(): squeeze the ACTIVE time (sleep / waiting for the first task / leaving are cut out) into B slots.
function squeeze(segs, errs, now, B) {
  const runs = []; let total = 0;
  segs.forEach(([a, act, label, sub], i) => {
    const b = i + 1 < segs.length ? segs[i + 1][0] : now;
    if (b > a && act !== 'idle' && act !== 'arrive' && act !== 'leave') { runs.push([a, b, act, total, label || '', sub || '']); total += b - a; }
  });
  const from = segs.length ? segs[0][0] : now;
  if (!total) return { from, span: 0, slots: [], shares: [], errs: [] };
  const w = total / B, slots = Array.from({ length: B }, () => ({})), sum = {};
  for (const [a, b, act, off] of runs) {
    sum[act] = (sum[act] || 0) + (b - a);
    for (let k = Math.floor(off / w); k < B && k * w < off + (b - a); k++) {
      const ov = Math.min(off + (b - a), (k + 1) * w) - Math.max(off, k * w);
      if (ov > 0) slots[k][act] = (slots[k][act] || 0) + ov;
    }
  }
  const pick = (o) => Object.keys(o).sort((x, y) => o[y] - o[x])[0] || '';
  // what was going on in the middle of each slot: [label, act, sub, clock time] – for the hover tip and replay
  const lab = []; let ri = 0;
  for (let k = 0; k < B; k++) {
    const mid = (k + 0.5) * w;
    while (ri < runs.length - 1 && runs[ri][3] + runs[ri][1] - runs[ri][0] <= mid) ri++;
    const [a, , act, off, label, sub] = runs[ri];
    lab.push([label, act, sub, Math.round(a + (mid - off))]);
  }
  const at = (t) => { for (const [a, b, , off] of runs) if (t >= a && t <= b) return off + (t - a); const prev = runs.filter((r) => r[1] <= t).pop(); return prev ? prev[3] + prev[1] - prev[0] : 0; };
  return { from, span: total, slots: slots.map(pick), lab, shares: Object.entries(sum).map(([a, ms]) => [a, Math.round((ms / total) * 1000) / 10]).sort((x, y) => y[1] - x[1]), errs: errs.map((t) => Math.min(B - 1, Math.floor(at(t) / w))) };
}
const tlSummary = (segs, errs, startedAt, now) => squeeze(segs, errs, now, 96);
function timelineHtml(tl, full) {
  if (!tl || !tl.slots || !tl.slots.length) return '';
  const n = tl.slots.length, stops = [];
  for (let i = 0; i < n;) { let j = i; while (j + 1 < n && tl.slots[j + 1] === tl.slots[i]) j++; const c = TL_COL[tl.slots[i]] || 'transparent'; stops.push(`${c} ${(i / n * 100).toFixed(2)}% ${((j + 1) / n * 100).toFixed(2)}%`); i = j + 1; }
  const errs = [...new Set(tl.errs || [])].map((k) => `<i style="left:${((k + 0.5) / n * 100).toFixed(2)}%"></i>`).join('');
  const shares = tl.shares.filter(([a, p]) => p >= 1 && a !== 'arrive').slice(0, full ? 6 : 3)
    .map(([a, p]) => `<span title="${TL_NAME[a] || a}"><u style="background:${TL_COL[a] || '#ccc'}"></u>${TL_ICON[a] || ''} ${full ? (TL_NAME[a] || a) + ' ' : ''}${Math.round(p)}%</span>`).join('');
  const st = new Date(tl.from).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return `<div class="tl"><div class="tl-head"><span>Active time · session since ${st} · ${fmtDur(tl.span)} working</span>${(tl.errs || []).length ? `<span class="tl-e">🐛 ${tl.errs.length}</span>` : ''}</div>`
    + `<div class="tl-bar" style="background:linear-gradient(90deg,${stops.join(',')})">${errs}</div><div class="tl-shares">${shares}</div></div>`;
}

// Card offsets: one for the village view, one for the zoomed-in view, saved in localStorage
let drag = null;
const cardOff = (() => { try { return JSON.parse(localStorage.getItem('agentovo.cards') || '{}'); } catch { return {}; } })();
const saveCardOff = () => { try { localStorage.setItem('agentovo.cards', JSON.stringify(cardOff)); } catch {} };
const lastDock = new Map();
const cardMode = (key) => ((lastDock.get(key) || 0) > 0.5 ? 'dock' : 'ov');
function offOf(key, mode, peek) {
  const c = cardOff[key] || (peek ? null : (cardOff[key] = {}));
  if (!c) return { x: 0, y: 0 };
  return c[mode] || (peek ? { x: 0, y: 0 } : (c[mode] = { x: 0, y: 0 }));
}

const cardsEl = document.getElementById('cards');
const tlTip = document.getElementById('tl-tip');
function tlAt(r, bar, e) {                                             // the timeline slot under the pointer
  const tl = r.data.tl; if (!tl || !tl.slots || !tl.slots.length) return null;
  const b = bar.getBoundingClientRect(), n = tl.slots.length, k = clamp(Math.floor((e.clientX - b.left) / b.width * n), 0, n - 1);
  const lab = tl.lab && tl.lab[k];
  return lab ? lab : [TL_NAME[tl.slots[k]] || '', tl.slots[k], '', tl.from];
}
const cardEls = new Map();
const esc = (x) => String(x ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtDur = (ms) => { const m = Math.floor(ms / 60000); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
const fmtTime = (t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

function updateCards(lay, now) {
  const keep = new Set();
  for (const L of lay) {
    const { r, s, x, y } = L;
    keep.add(r.key);
    let el = cardEls.get(r.key);
    if (!el) {
      el = { sign: document.createElement('div'), card: document.createElement('div'), html: '' };
      el.sign.className = 'sign'; el.card.className = 'card';
      el.card.onpointerdown = (e) => {
        if (e.button) return;
        const bar = e.target.closest('.tl-bar');
        if (bar) { const lab = tlAt(r, bar, e); if (lab) r.replay = { act: lab[1], sub: lab[2], label: lab[0] || TL_NAME[lab[1]] || lab[1], t: lab[3], until: lastT + 6000 }; return; }
        if (e.target.closest('.reset')) { delete cardOff[r.key]; saveCardOff(); return; }
        const mode = cardMode(r.key), o = offOf(r.key, mode);
        drag = { key: r.key, mode, sx: e.clientX, sy: e.clientY, ox: o.x, oy: o.y, moved: false };
        el.card.setPointerCapture(e.pointerId);
      };
      el.card.onpointermove = (e) => {
        const bar = !drag && e.target.closest('.tl-bar');
        const lab = bar && tlAt(r, bar, e);
        if (lab) {
          tlTip.textContent = `${fmtTime(lab[3])}  ${TL_ICON[lab[1]] || ''} ${lab[0] || TL_NAME[lab[1]] || lab[1]}  ·  click to replay`;
          const b = bar.getBoundingClientRect(); tlTip.style.transform = `translate(${e.clientX}px, ${b.top - 6}px) translate(-50%, -100%)`; tlTip.style.opacity = 1;
        } else tlTip.style.opacity = 0;
        if (!drag || drag.key !== r.key) return;
        const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
        if (!drag.moved && Math.hypot(dx, dy) < 5) return;
        drag.moved = true; el.card.classList.add('dragging');
        const o = offOf(r.key, drag.mode); o.x = drag.ox + dx; o.y = drag.oy + dy;
      };
      el.card.onpointerup = () => {
        if (!drag || drag.key !== r.key) return;
        el.card.classList.remove('dragging');
        if (drag.moved) saveCardOff(); else toggleFocus(r.key);       // a plain click still zooms in / out
        drag = null;
      };
      el.card.onpointerleave = () => { tlTip.style.opacity = 0; };
      cardsEl.append(el.sign, el.card); cardEls.set(r.key, el);
    }
    const d = r.data, bob = Math.sin(performance.now() / 1000 * 0.6 + r.phase) * 4 * s;
    const alpha = roomAlpha(r, now) * (L.fade ?? 1);
    let sx = x, sy = y + (-WH - 62) * s + bob, ss = s, kx = x, ky = y + CARD_Y * s + bob, ks = s;
    const dk = L.dock || 0;
    if (dk) { // zoomed in: the sign docks at the top, the card at the bottom
      const cs = Math.min(1.15, (W - 24) / 300), ch = (el.card.offsetHeight || 150) * cs;
      sx = lerp(sx, W / 2, dk); sy = lerp(sy, 64, dk); ss = lerp(ss, 1.15, dk);
      kx = lerp(kx, W / 2, dk); ky = lerp(ky, H - ch - 14, dk); ks = lerp(ks, cs, dk);
    }
    el.sign.style.transform = `translate(${sx - 150}px, ${sy}px) scale(${ss})`;
    const ov = offOf(r.key, 'ov', true), dc = offOf(r.key, 'dock', true);
    kx += lerp(ov.x, dc.x, dk); ky += lerp(ov.y, dc.y, dk);
    lastDock.set(r.key, dk);
    el.card.classList.toggle('moved', !!(ov.x || ov.y || dc.x || dc.y));
    el.card.style.transform = `translate(${kx - 150}px, ${ky}px) scale(${ks})`;
    el.sign.style.opacity = el.card.style.opacity = alpha;
    el.card.style.pointerEvents = alpha < 0.2 ? 'none' : '';
    const va = r.vact;
    let icon = d.icon, text = d.text, detail = d.detail;
    if (va === 'thinking' && d.act !== 'thinking') { icon = '💭'; text = 'Thinking about what to do next'; detail = `last: ${d.text}${d.detail ? ' · ' + d.detail : ''}`; }
    if (va === 'lounge') { icon = '📖'; text = 'Waiting for the first task (reading in the armchair)'; }
    if (va === 'celebrate') { icon = '🎉'; text = 'Done!'; }
    if (va === 'sleep') { icon = '💤'; text = d.sub === 'waiting' ? 'Sleeping, waiting for you' : 'Done – asleep in bed'; detail = 'send it a new task to wake it up'; }
    if (r.bug && now - r.bug.t0 < 3500) { icon = '🐛'; text = 'Hit an error'; }
    const done = (d.todos || []).filter((x) => x.status === 'completed').length;
    const meta = [
      d.model ? `${['', '🌱', '🧡', '🕶️', '🔥'][tierOf(d.model).lvl]} ${d.model.label}` : '', d.effort ? `🧠 reasoning: ${d.effort}` : '', `⏱ ${fmtDur(Date.now() - d.startedAt)}`, `🔧 ${d.counts.tools} tools`, d.files ? `📄 ${d.files} files` : '',
      d.todos && d.todos.length ? `📋 ${done}/${d.todos.length}` : '',
      d.ctx && d.ctx.max ? `🫙 context ${Math.round(d.ctx.used / d.ctx.max * 100)}%` : '', d.dirty ? `📄 ${d.dirty} uncommitted` : '', r.kids.size ? `🐣 ${r.kids.size} ${r.kids.size === 1 ? 'little Claude' : 'little Claudes'}` : '',
    ].filter(Boolean);
    const showLog = s > 0.62 || (L.dock || 0) > 0.5;
    const html = `<button class="reset" title="Put the card back">↺</button><div class="act"><span class="ic">${esc(icon)}</span><span>${esc(text)}</span></div>`
      + `<div class="detail">${esc(detail)}</div>`
      + ((d.kids || []).length ? `<div class="helper">🐣 ${esc(d.kids.slice(0, 2).map((k) => `${k.icon} ${k.text}${k.detail ? ': ' + k.detail : ''}`).join(' · '))}</div>` : '')
      + `<div class="meta">${meta.map((m) => `<b>${esc(m)}</b>`).join('')}</div>`
      + timelineHtml(d.tl, (L.dock || 0) > 0.5)
      + ((L.dock || 0) > 0.5 && earned(r).length ? `<div class="trophies">${earned(r).map(([, , ic, name]) => `<span title="${esc(name)}">${ic}</span>`).join('')}<small>project trophies</small></div>` : '')
      + (showLog ? `<ul class="log">${d.history.slice(1, 4).map((h) => `<li><time>${fmtTime(h.t)}</time>${esc(h.icon)} ${esc(h.text)}</li>`).join('')}</ul>` : '');
    const K = tierOf(d.model);
    const signHtml = `<span><i style="background:${K.col}"></i>${esc(d.project)}${d.model ? `<em class="model t${K.lvl}">${esc(d.model.label)}</em>` : ''}${d.effort ? `<em class="effort e${(EFFORTS[d.effort] || [0])[0]}">${esc(d.effort)}</em>` : ''}</span>`;
    if (html !== el.html) { el.card.innerHTML = html; el.html = html; }
    if (signHtml !== el.signHtml) { el.sign.innerHTML = signHtml; el.signHtml = signHtml; el.sign.title = d.cwd || ''; }
    el.card.classList.toggle('asking', va === 'asking');
    el.card.classList.toggle('replaying', !!r.replay);
  }
  for (const [k, el] of cardEls) if (!keep.has(k)) { el.sign.remove(); el.card.remove(); cardEls.delete(k); }
}

function roomAlpha(r, now) {
  let a = clamp((now - r.born) / 900, 0, 1);
  if (r.vact === 'leave') a = Math.min(a, clamp(1 - (now - r.vsince - 3800) / 2500, 0, 1));
  if (r.gone) a = Math.min(a, clamp(1 - (now - r.gone) / 800, 0, 1));
  return a;
}

function toggleFocus(key) { focusKey = focusKey === key ? null : key; }

// Rope bridges link islands that work on the same project; doves carry messages across.
function bridgePairs(lay) {
  const pairs = [], byProj = new Map();
  for (const L of lay) { const k = L.r.data.project; if (!byProj.has(k)) byProj.set(k, []); byProj.get(k).push(L); }
  for (const g of byProj.values()) for (let i = 0; i + 1 < g.length; i++) pairs.push([g[i], g[i + 1]]);
  return pairs;
}
function drawBridges(lay, cam, t, now) {
  const pairs = bridgePairs(lay); if (!pairs.length) return;
  ctx.save();
  if (cam.e) { ctx.translate(cam.ax, cam.ay); ctx.scale(cam.m, cam.m); ctx.translate(-cam.bx, -cam.by); }
  for (const [A, B] of pairs) {
    const [L1, L2] = A.x <= B.x ? [A, B] : [B, A];
    const bob = (L) => Math.sin(t * 0.6 + L.r.phase) * 4 * L.s;
    const a = [L1.x + 150 * L1.s, L1.y + 150 * L1.s + bob(L1)], b = [L2.x - 150 * L2.s, L2.y + 150 * L2.s + bob(L2)]; // anchored in the rock under the grass
    const sc = (L1.s + L2.s) / 2, sag = Math.max(18, Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.16) + Math.sin(t * 1.1) * 2;
    const pt = (k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k) + Math.sin(k * Math.PI) * sag];
    ctx.globalAlpha = Math.min(roomAlpha(L1.r, now), roomAlpha(L2.r, now)) * (cam.key ? 1 - cam.e : 1) * Math.min(L1.fade ?? 1, L2.fade ?? 1);
    if (ctx.globalAlpha < 0.02) continue;
    for (let k = 0.02; k < 0.99; k += 0.045) { const [x, y] = pt(k); ctx.fillStyle = T(k * 100 % 9 < 4.5 ? '#a87a50' : '#8a5a35'); ctx.fillRect(x - 3 * sc, y - 1.5 * sc, 6 * sc, 5 * sc); }
    ctx.strokeStyle = T('#d9b77a'); ctx.lineWidth = 1.4 * sc;
    for (const off of [-14, -12]) { ctx.beginPath(); for (let k = 0; k <= 1.001; k += 0.05) { const [x, y] = pt(k); ctx[k ? 'lineTo' : 'moveTo'](x, y + off * sc * (off === -14 ? 1 : 0.15)); } ctx.stroke(); }
    ctx.lineWidth = 0.8 * sc; for (let k = 0.05; k < 0.99; k += 0.09) { const [x, y] = pt(k); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 14 * sc); ctx.stroke(); }
    for (const [x, y] of [a, b]) { ctx.fillStyle = T('#6d4b37'); ctx.fillRect(x - 2 * sc, y - 18 * sc, 4 * sc, 20 * sc); }
    // a dove carries the message along the bridge
    for (const [from, to] of [[L1, L2], [L2, L1]]) {
      const d = from.r.bridgeDove; if (!d || now - d > 2600) continue;
      const k = ease((now - d) / 2600), kk = from === L1 ? k : 1 - k, [x, y] = pt(kk);
      ctx.globalAlpha = 1; drawBird(x, y - 34 * sc - Math.sin(k * Math.PI) * 30, t, from !== L1);
    }
  }
  ctx.restore();
}

// Camera: smooth zoom from the overview into one room (and back).
// The whole world is scaled around the focused island, so neighbours fly off-screen.
let zoomP = 0, camKey = null;
const easeIO = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const ROOM_BOX = { w: 452, h: 350, cy: 36 };                          // the room (walls + floor) in local px
let zoomMul = 1.05;                                                   // how far in we go (mouse wheel changes it)
function camera(lay, dt) {
  zoomP = clamp(zoomP + (focusKey ? 1 : -1) * dt / 0.9, 0, 1);
  if (focusKey) camKey = focusKey; else if (!zoomP) camKey = null;
  const F = camKey && lay.find((L) => L.r.key === camKey);
  if (!F || !zoomP) return { e: 0, m: 1, ax: 0, ay: 0, bx: 0, by: 0, key: null };
  const e = easeIO(zoomP), r = F.r;
  const top = 100, bottom = 20;
  const Z = Math.min((W - 40) / ROOM_BOX.w, (H - top - bottom) / ROOM_BOX.h) * zoomMul;
  // the camera looks at Claude (a bit towards the room's centre) and glides after it
  const [cxL, cyL] = P(r.x, r.y, 26), k = clamp((zoomMul - 1) / 1.2, 0, 1);
  const fx = clamp(lerp(0, cxL, 0.75 * k), -150, 150), fy = clamp(lerp(ROOM_BOX.cy, cyL, 0.75 * k), -60, 150);
  if (r.camF == null || zoomP < 0.05) r.camF = [fx, fy];
  r.camF[0] += (fx - r.camF[0]) * Math.min(1, dt * 2.5); r.camF[1] += (fy - r.camF[1]) * Math.min(1, dt * 2.5);
  const bx = F.x + r.camF[0] * F.s, by = F.y + r.camF[1] * F.s;
  return { e, m: Math.pow(Z / F.s, e), ax: lerp(bx, W / 2, e), ay: lerp(by, top + (H - top - bottom) / 2, e), bx, by, key: camKey };
}
cv.addEventListener('wheel', (e) => {
  if (!focusKey) return;
  e.preventDefault();
  zoomMul = clamp(zoomMul * Math.exp(-e.deltaY * 0.0015), 0.9, 3.2);
}, { passive: false });
const camPt = (c, x, y) => [c.ax + c.m * (x - c.bx), c.ay + c.m * (y - c.by)];
let lastLayout = [];
cv.addEventListener('click', (e) => {
  if (focusKey) { focusKey = null; return; }                           // zoomed in: any click zooms back out
  for (const L of lastLayout) {
    const [x, y, w, h] = L.cell;
    if (e.clientX >= x && e.clientX <= x + w && e.clientY >= y && e.clientY <= y + h) { toggleFocus(L.r.key); return; }
  }
});
addEventListener('keydown', (e) => { if (e.key === 'Escape') { focusKey = null; document.getElementById('legend').classList.add('hidden'); } });

// HUD
const $ = (id) => document.getElementById(id);
$('btn-legend').onclick = () => $('legend').classList.toggle('hidden');
$('legend-close').onclick = () => $('legend').classList.add('hidden');
$('zoom-hint').onclick = () => { focusKey = null; };
$('btn-mini').onclick = openMini;
$('legend').onclick = (e) => { if (e.target.id === 'legend') $('legend').classList.add('hidden'); };
$('btn-demo').onclick = () => { demo = !demo; if (demo) startDemo(); $('btn-demo').classList.toggle('on', demo); $('btn-demo').textContent = demo ? '✨ Demo on' : '✨ Demo'; };
$('legend-grid').innerHTML = Object.values(ACT_INFO).map(([ic, title, tools]) => `<div><span class="ic">${ic}</span><span><b>${title}</b><small>${tools}</small></span></div>`).join('')
  + [['🌱', 'Haiku', 'small Claude with a sprout and blush'], ['🧡', 'Sonnet', 'the classic Claude from the terminal'], ['🕶️', 'Opus', 'pixel sunglasses, cape, glowing aura'], ['🔥', 'Fable / Mythos', 'levitates, glowing eyes, flame crown, rune ring']]
    .map(([ic, n, d]) => `<div><span class="ic">${ic}</span><span><b>Claude ${n}</b><small>${d}</small></span></div>`).join('')
  + `<div><span class="ic">🧠</span><span><b>Reasoning (effort)</b><small>bars next to the head: low ▮ · medium ▮▮ · high ▮▮▮ · xhigh ▮▮▮▮ · max ▮▮▮▮▮ – they pulse while thinking</small></span></div>`;

let notifiedAsking = new Set();
const MINI_MODE = new URLSearchParams(location.search).has('mini');
let miniWin = null;
function miniHtml() {
  const list = [...rooms.values()].filter((r) => !r.data.ending).sort((a, b) => (b.vact === 'asking') - (a.vact === 'asking'));
  if (!list.length) return '<p class="m-empty">🌙 No agents right now</p>';
  return list.map((r) => {
    const d = r.data, va = r.vact || visualAct(r, lastT), cls = va === 'asking' ? 'ask' : va === 'sleep' ? 'zzz' : 'busy';
    const ic = va === 'sleep' ? '💤' : d.icon, txt = va === 'sleep' ? 'Asleep – waiting for you' : d.text;
    const info = [d.model ? d.model.label : '', d.effort, d.ctx && d.ctx.max ? 'ctx ' + Math.round(d.ctx.used / d.ctx.max * 100) + '%' : ''].filter(Boolean).join(' · ');
    return `<div class="m-row ${cls}" data-key="${esc(r.key)}"><i></i><b>${esc(d.project)}</b><span>${esc(ic)} ${esc(txt)}</span><em>${esc(info)}</em></div>`;
  }).join('');
}
function openMini() {
  if (miniWin && !miniWin.closed) { miniWin.focus(); return; }
  if (window.documentPictureInPicture) {
    documentPictureInPicture.requestWindow({ width: 320, height: 260 }).then((w) => {
      miniWin = w;
      for (const l of document.querySelectorAll('link[rel=stylesheet]')) { const c = w.document.createElement('link'); c.rel = 'stylesheet'; c.href = l.href; w.document.head.append(c); }
      w.document.title = 'Agentovo'; w.document.body.className = 'mini'; w.document.body.innerHTML = '<div id="mini"></div>';
      w.document.body.onclick = (e) => { const row = e.target.closest('.m-row'); if (row) { focusKey = row.dataset.key; window.focus(); } };
      w.addEventListener('pagehide', () => { miniWin = null; });
      updateHud(lastT);
    }).catch(() => { miniWin = window.open('?mini', 'agentovo-mini', 'popup,width=340,height=300'); });
  } else miniWin = window.open('?mini' + (demo ? '&demo' : ''), 'agentovo-mini', 'popup,width=340,height=300');
}
addEventListener('message', (e) => { if (e.origin === location.origin && e.data && e.data.agentovoFocus) { focusKey = e.data.agentovoFocus; window.focus(); } });
if (MINI_MODE) {
  document.body.classList.add('mini');
  $('mini').onclick = (e) => { const row = e.target.closest('.m-row'); if (row && window.opener) { window.opener.postMessage({ agentovoFocus: row.dataset.key }, location.origin); window.opener.focus(); } };
}

function updateHud(now) {
  if (MINI_MODE) { $('mini').innerHTML = miniHtml(); return; }
  if (miniWin && !miniWin.closed && miniWin.document && miniWin.document.getElementById('mini')) miniWin.document.getElementById('mini').innerHTML = miniHtml();
  const list = sessionsNow().filter((s) => !s.ending);
  const waiting = [...rooms.values()].filter((r) => r.vact === 'asking');
  $('chip-agents').textContent = `🧙 ${list.length} ${list.length === 1 ? 'agent' : 'agents'}`;
  $('chip-wait').classList.toggle('hidden', !waiting.length);
  $('chip-wait').textContent = `🔔 ${waiting.length} waiting for you`;
  $('chip-clock').textContent = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  document.title = waiting.length ? `(🔔${waiting.length}) Agentovo` : 'Agentovo';
  $('empty').classList.toggle('hidden', rooms.size > 0);
  // system notification when an agent waits and the window is in the background
  for (const r of waiting) {
    const id = r.key + ':' + r.data.seq;
    if (!notifiedAsking.has(id) && document.hidden && !demo && 'Notification' in window && Notification.permission === 'granted') {
      new Notification(`The agent in “${r.data.project}” needs you`, { body: r.data.detail || r.data.text, tag: r.key });
    }
    notifiedAsking.add(id);
  }
  if (notifiedAsking.size > 300) notifiedAsking = new Set([...notifiedAsking].slice(-100));
}
addEventListener('click', () => { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); }, { once: true });

// ───────────────────────── main loop ─────────────────────────
let lastT = performance.now(), hudAt = 0;
const params = new URLSearchParams(location.search);
const hourOverride = params.has('hour') ? +params.get('hour') : null;

let lastErr = null;
function reportError(err) { if (!lastErr) console.error(err); lastErr = err; }
let timeOffset = 0;
// Adaptive frame rate: if frames get expensive the calm scene runs at ~30 fps (zooming and dragging stay at full rate)
let slowAvg = 0, skipOdd = false, busyUntil = 0;
const fpsParam = +params.get('fps') || 0;
function frame(rafMs) {
  requestAnimationFrame(frame);
  const calm = !drag && rafMs > busyUntil && (zoomP === 0 || zoomP === 1);
  const want30 = fpsParam ? fpsParam <= 30 : slowAvg > 11;
  if (calm && want30 && (skipOdd = !skipOdd)) return;
  const t0 = performance.now();
  step(rafMs + timeOffset);
  slowAvg = slowAvg * 0.95 + (performance.now() - t0) * 0.05;
}
addEventListener('wheel', () => { busyUntil = performance.now() + 400; }, { passive: true });
function step(nowMs) {
  const dt = Math.min(0.05, (nowMs - lastT) / 1000); lastT = nowMs;
  const t = nowMs / 1000;
  const d = new Date();
  HOUR = hourOverride ?? d.getHours() + d.getMinutes() / 60;
  NIGHT = nightAt(HOUR); SKYC = skyAt(HOUR); SEASON = seasonNow();

  if (demo) demoTick(nowMs);
  sync(nowMs);
  if (MINI_MODE) { for (const r of rooms.values()) r.vact = visualAct(r, nowMs); if (nowMs - hudAt > 500) { hudAt = nowMs; updateHud(nowMs); } return; }

  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  drawSky(t);

  let list = [...rooms.values()].sort((a, b) => (a.data.startedAt || 0) - (b.data.startedAt || 0) || (a.key < b.key ? -1 : 1));
  if (params.has('focus') && !step.focused && list.length) { step.focused = true; focusKey = list[clamp(+params.get('focus') || 0, 0, list.length - 1)].key; } // ?focus=N – for screenshots
  const lay = layout(list);
  lastLayout = lay;
  for (const L of lay) { const r = L.r; r.lift = (r.lift || 0) + ((r.vact === 'asking' ? 1 : 0) - (r.lift || 0)) * Math.min(1, dt * 3); }
  const maxLift = lay.reduce((m, L) => Math.max(m, L.r.lift), 0);
  for (const L of lay) { const k = L.r.lift; L.s *= 1 + 0.08 * k; L.y -= 30 * k * L.s; L.fade = 1 - 0.2 * Math.max(0, maxLift - k); L.dim = 0.3 * Math.max(0, maxLift - k); }
  lay.sort((a, b) => a.r.lift - b.r.lift);                            // the lifted island is drawn on top
  const cam = camera(lay, dt);
  // the focused room is drawn last so it stays on top while zooming
  const order = cam.key ? [...lay.filter((L) => L.r.key !== cam.key), ...lay.filter((L) => L.r.key === cam.key)] : lay;
  drawBridges(lay, cam, t, nowMs);
  for (const L of order) {
    const r = L.r;
    updateRoom(r, t, dt, nowMs);
    const fade = (cam.key && r.key !== cam.key ? 1 - cam.e : 1) * L.fade;
    if (fade <= 0.01) continue;
    const alpha = roomAlpha(r, nowMs) * fade;
    const rise = (1 - ease(clamp((nowMs - r.born) / 900, 0, 1))) * 60;
    const bob = Math.sin(t * 0.6 + r.phase) * 4;
    ctx.save();
    ctx.globalAlpha = alpha;
    if (cam.e) { ctx.translate(cam.ax, cam.ay); ctx.scale(cam.m, cam.m); ctx.translate(-cam.bx, -cam.by); }
    ctx.translate(L.x, L.y + (bob + rise) * L.s);
    ctx.scale(L.s, L.s);
    if (r.lift > 0.02) { ctx.globalCompositeOperation = 'lighter'; glow(0, 60, 330, '#ffcf6b', 0.28 * r.lift * (0.75 + 0.25 * Math.sin(t * 3))); ctx.globalCompositeOperation = 'source-over'; }
    try { drawRoom(r, t, dt, nowMs); } catch (err) { reportError(err); }
    if (L.dim > 0.01) { // dim the others with a dusky veil in the island's silhouette (stays opaque, unlike lowering alpha)
      const k = r.rock;
      ctx.globalAlpha = L.dim * roomAlpha(r, nowMs);
      poly([k.L, P(-M, N + M, 0), P(-M, N - 0.5, 0), P(-0.4, N, WH), P(-0.4, -0.4, WH), P(N, -0.4, WH), P(N - 0.5, -M, 0), P(N + M, -M, 0), k.R, ...k.right, k.tip, ...[...k.left].reverse()], 'rgb(40,36,80)');
    }
    ctx.restore();
  }
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0); drawWeather(t, dt);
  updateCards(lay.map((L) => {
    if (!cam.e) return L;
    const [x, y] = camPt(cam, L.x, L.y);
    return { ...L, x, y, s: L.s * cam.m, fade: (L.r.key === cam.key ? 1 : 1 - cam.e) * L.fade, dock: L.r.key === cam.key ? cam.e : 0 };
  }), nowMs);
  const hint = $('zoom-hint'); hint.style.opacity = cam.e; hint.style.pointerEvents = cam.e > 0.5 ? 'auto' : 'none';
  if (nowMs - hudAt > 500) { hudAt = nowMs; updateHud(nowMs); }
  if (lastErr && params.has('debug')) { ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.fillStyle = '#fff'; ctx.font = '14px monospace'; ctx.textAlign = 'left'; String(lastErr.stack || lastErr).split('\n').slice(0, 6).forEach((l, i) => ctx.fillText(l, 20, H - 120 + i * 18)); }
}

if (params.has('demo')) $('btn-demo').click();
connect();
// ?warm=N – simulate N seconds before the first frame (for screenshots and tests)
let warmed = false;
function warmUp() {
  if (warmed || !params.has('warm')) return;
  warmed = true;
  const n = +params.get('warm') * 30, t0 = performance.now() + timeOffset;
  for (let i = 0; i < n; i++) step(t0 + i * 33.3);
  timeOffset += n * 33.3;
}
if (demo) warmUp();
else if (params.has('warm') && location.protocol !== 'file:') {
  try { const x = new XMLHttpRequest(); x.open('GET', 'state', false); x.send(); serverSessions = JSON.parse(x.responseText).sessions; setConn(true); warmUp(); } catch {}
}
requestAnimationFrame(frame);
