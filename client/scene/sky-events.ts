import { mix, rgba } from './color.ts';
import { glow } from './glow.ts';
import { clamp, lerp, TAU } from './math.ts';
import type { Sky } from './sky.ts';

// Colors of one frame: far things take on the haze of the sky.
type Tone = { haze: (c: string, a?: number) => string; night: number };

// One drawing at the origin, facing right, at size 1. `p` runs from 0 to 1 over the event,
// `t` is the clock in seconds.
type Draw = (g: CanvasRenderingContext2D, p: number, t: number, tone: Tone, seed: number) => void;

// `night` is the range of the sky's night value in which the event fits. `path` gives where it is at `p`, in
// fractions of the window, from a seed in 0..1.
type Kind = {
  night: [number, number];
  seconds: number;
  path: (p: number, seed: number) => [number, number];
  draw: Draw;
};

// Crosses the whole window at a height from the seed, with a gentle wave.
const across =
  (top: number, span: number, wave: number) =>
  (p: number, seed: number): [number, number] => [
    lerp(-0.08, 1.08, p),
    top + seed * span + Math.sin(p * TAU * 1.5 + seed * 9) * wave,
  ];

// Drifts a short way, starting somewhere in the middle of the window; the event fades in and out on the way.
const drift =
  (dx: number, dy: number, top: number, span: number) =>
  (p: number, seed: number): [number, number] => [0.15 + seed * 0.55 + dx * p, top + seed * span + dy * p];

function blob(g: CanvasRenderingContext2D, puffs: [number, number, number][]): void {
  g.beginPath();
  for (const [x, y, r] of puffs) {
    g.moveTo(x + r, y);
    g.arc(x, y, r, 0, TAU);
  }
  g.fill();
}

const WHALE: [number, number, number][] = [
  [-26, 1, 8],
  [-14, -2, 11],
  [0, -4, 13],
  [14, -3, 12],
  [25, 0, 9],
  [-4, 5, 10],
  [12, 5, 8],
];

const whale: Draw = (g, p, t, tone) => {
  g.fillStyle = tone.haze('#9fb0e0', 0.7);
  g.save();
  g.translate(0, 2.5);
  blob(g, WHALE);
  g.restore();
  g.fillStyle = tone.haze('#f4f6ff', 0.95);
  blob(g, WHALE);
  g.save();
  g.translate(-31, 0);
  g.rotate(Math.sin(t * 2) * 0.3);
  g.beginPath();
  g.moveTo(4, 0);
  g.quadraticCurveTo(-6, -1, -13, -10);
  g.quadraticCurveTo(-8, 0, -13, 9);
  g.quadraticCurveTo(-6, 1, 4, 0);
  g.fill();
  g.restore();
  g.fillStyle = tone.haze('#c9d3f2', 0.8);
  g.beginPath();
  g.ellipse(6, 8, 17, 4, 0, 0, TAU);
  g.fill();
  g.fillStyle = tone.haze('#3d3a66');
  g.beginPath();
  g.arc(24, -2, 1.5, 0, TAU);
  g.fill();
  // A spout now and then.
  const spout = (t * 0.35 + p) % 1;
  if (spout < 0.3) {
    g.fillStyle = tone.haze('#ffffff', 0.7 * (1 - spout / 0.3));
    const up = spout * 60;
    blob(g, [
      [18, -14 - up, 3 + up * 0.15],
      [14, -18 - up * 0.8, 2 + up * 0.1],
      [22, -18 - up * 0.8, 2 + up * 0.1],
    ]);
  }
};

const BALLOON_STRIPES = ['#e8765a', '#ffd27a', '#e8765a', '#7fc8c2'];

const balloon: Draw = (g, _p, t, tone, seed) => {
  g.translate(0, Math.sin(t * 0.8 + seed * 7) * 2);
  g.save();
  g.beginPath();
  g.arc(0, -16, 11, Math.PI * 0.85, Math.PI * 2.15);
  g.quadraticCurveTo(7, -4, 3, 0);
  g.lineTo(-3, 0);
  g.quadraticCurveTo(-7, -4, -10.5, -12);
  g.clip();
  for (const [i, c] of BALLOON_STRIPES.entries()) {
    g.fillStyle = tone.haze(c);
    g.fillRect(-12 + i * 6, -28, 6, 30);
  }
  g.restore();
  g.strokeStyle = tone.haze('#5a4030');
  g.lineWidth = 0.6;
  g.beginPath();
  g.moveTo(-3, 0);
  g.lineTo(-2.5, 4);
  g.moveTo(3, 0);
  g.lineTo(2.5, 4);
  g.stroke();
  g.fillStyle = tone.haze('#8a5a35');
  g.fillRect(-3, 4, 6, 4);
};

const birds: Draw = (g, _p, t, tone) => {
  g.strokeStyle = tone.haze('#3b3551', 0.85);
  g.lineWidth = 1.4;
  g.lineCap = 'round';
  g.beginPath();
  for (let i = 0; i < 9; i++) {
    const row = Math.ceil(i / 2);
    const side = i % 2 ? 1 : -1;
    const x = -row * 11;
    const y = side * row * 7 + Math.sin(t * 1.7 + i) * 1.5;
    const flap = Math.sin(t * 9 + i * 1.3) * 3;
    g.moveTo(x - 5, y - flap);
    g.quadraticCurveTo(x - 2, y - 1, x, y + 1);
    g.quadraticCurveTo(x + 2, y - 1, x + 5, y - flap);
  }
  g.stroke();
};

const ship: Draw = (g, _p, t, tone) => {
  g.translate(0, Math.sin(t * 0.9) * 2.5);
  g.rotate(Math.sin(t * 0.7) * 0.05);
  const flap = Math.sin(t * 3) * 4;
  g.fillStyle = tone.haze('#f5efe0', 0.9);
  g.beginPath();
  g.moveTo(-6, 2);
  g.quadraticCurveTo(-14, -6 + flap, -22, -2 + flap);
  g.quadraticCurveTo(-14, 2, -6, 4);
  g.fill();
  g.strokeStyle = tone.haze('#5a3a26');
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(0, -24);
  g.stroke();
  g.fillStyle = tone.haze('#fbf3dd');
  g.beginPath();
  g.moveTo(1, -22);
  g.quadraticCurveTo(11, -14, 1, -4);
  g.fill();
  g.beginPath();
  g.moveTo(-1, -20);
  g.quadraticCurveTo(-9, -13, -1, -6);
  g.fill();
  g.fillStyle = tone.haze('#d0543f');
  g.fillRect(0, -27, 6, 3);
  g.fillStyle = tone.haze('#7a4a2c');
  g.beginPath();
  g.moveTo(-18, -1);
  g.lineTo(18, -1);
  g.quadraticCurveTo(14, 7, 0, 7);
  g.quadraticCurveTo(-14, 7, -18, -1);
  g.fill();
  if (tone.night > 0.3) glow(g, 15, -4, 10, '#ffcf7a', tone.night * 0.8);
};

const witch: Draw = (g, p, t, tone) => {
  g.translate(0, Math.sin(t * 4) * 1.5);
  glow(g, 0, -6, 26, '#cfd8ff', 0.25);
  for (let i = 1; i <= 6; i++) {
    const tw = 0.5 + 0.5 * Math.sin(t * 8 + i * 2);
    glow(g, -16 - i * 7, Math.sin(p * 30 - i) * 2, 3.5, '#ffe9a0', (0.8 - i * 0.1) * tw);
  }
  g.strokeStyle = tone.haze('#a07a52');
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(-14, 2);
  g.lineTo(14, -1);
  g.stroke();
  g.fillStyle = tone.haze('#d9b36a');
  g.beginPath();
  g.moveTo(-12, 1);
  g.lineTo(-22, -3);
  g.lineTo(-23, 4);
  g.lineTo(-21, 7);
  g.fill();
  const flutter = Math.sin(t * 10) * 2;
  g.fillStyle = tone.haze('#7b56b0');
  g.beginPath();
  g.moveTo(-3, 1);
  g.lineTo(5, 0);
  g.lineTo(2, -10);
  g.quadraticCurveTo(-6, -6, -12 + flutter, -1);
  g.fill();
  g.fillStyle = tone.haze('#f0d2bd');
  g.beginPath();
  g.arc(3, -12, 2.6, 0, TAU);
  g.fill();
  g.fillStyle = tone.haze('#4b3577');
  g.beginPath();
  g.moveTo(-2, -13);
  g.lineTo(8, -13);
  g.lineTo(1, -23);
  g.fill();
};

const lanterns: Draw = (g, _p, t, _tone, seed) => {
  for (let i = 0; i < 7; i++) {
    const x = (i - 3) * 16 + Math.sin(seed * 20 + i * 3) * 8 + Math.sin(t * 0.8 + i) * 3;
    const y = Math.sin(seed * 13 + i * 5) * 14 - (i % 3) * 10;
    const flicker = 0.85 + 0.15 * Math.sin(t * 6 + i * 2);
    glow(g, x, y, 14, '#ffb35c', 0.55 * flicker);
    g.fillStyle = rgba(mix('#ff9a4a', '#ffd88a', flicker - 0.7), 0.95);
    g.beginPath();
    g.ellipse(x, y, 2.6, 3.6, 0, 0, TAU);
    g.fill();
  }
};

const stars: Draw = (g, p) => {
  g.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    const start = (i * 0.37) % 0.65;
    const q = (p - start) / 0.3;
    if (q <= 0 || q >= 1) continue;
    const x = (i % 4) * 70 - 100 + q * 160;
    const y = Math.floor(i / 2) * 22 - 40 + q * 70;
    const a = Math.sin(q * Math.PI);
    const grad = g.createLinearGradient(x, y, x - 48, y - 21);
    grad.addColorStop(0, `rgba(255,250,225,${a})`);
    grad.addColorStop(1, 'rgba(255,250,225,0)');
    g.strokeStyle = grad;
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x - 48, y - 21);
    g.stroke();
    glow(g, x, y, 5, '#fff6d0', a);
  }
};

const KINDS: Kind[] = [
  { night: [0, 0.45], seconds: 16, path: across(0.3, 0.25, 0.02), draw: whale },
  { night: [0, 0.45], seconds: 14, path: drift(0.18, -0.08, 0.32, 0.25), draw: balloon },
  { night: [0, 0.35], seconds: 10, path: across(0.28, 0.3, 0.015), draw: birds },
  { night: [0, 1], seconds: 16, path: drift(0.25, -0.02, 0.3, 0.25), draw: ship },
  { night: [0.6, 1], seconds: 8, path: across(0.28, 0.3, 0.04), draw: witch },
  { night: [0.35, 1], seconds: 14, path: drift(0.06, -0.3, 0.7, 0.1), draw: lanterns },
  { night: [0.7, 1], seconds: 4, path: drift(0, 0, 0.1, 0.15), draw: stars },
];

// Size of the drawings on a 900 px tall window.
const SIZE = 1.8;

// Seconds between the end of one event and the start of the next.
const GAP: [number, number] = [20, 60];

type Event = { kind: Kind; start: number; dir: 1 | -1; seed: number };

let current: Event | null = null;
let last: Kind | null = null;
let nextAt: number | null = null;

const gap = (t: number) => t + GAP[0] + Math.random() * (GAP[1] - GAP[0]);

// Starts an event that fits the time of day, never the same as the one before.
function pick(t: number, night: number): Event | null {
  const fit = KINDS.filter((k) => k !== last && night >= k.night[0] && night <= k.night[1]);
  const kind = fit[Math.floor(Math.random() * fit.length)];
  if (!kind) return null;
  last = kind;
  return { kind, start: t, dir: Math.random() < 0.5 ? 1 : -1, seed: Math.random() };
}

// A rare small sight in the far sky: one at a time, a few seconds long, then a pause of 20 to 60 s.
export function drawSkyEvent(g: CanvasRenderingContext2D, t: number, w: number, h: number, sky: Sky): void {
  nextAt ??= gap(t);
  if (!current && t >= nextAt) current = pick(t, sky.night);
  if (!current) return;
  const { kind, start, dir, seed } = current;
  const p = (t - start) / kind.seconds;
  if (p >= 1 || p < 0) {
    current = null;
    nextAt = gap(t);
    return;
  }
  const [fx, fy] = kind.path(p, seed);
  const x = dir === 1 ? fx * w : (1 - fx) * w;
  const k = SIZE * clamp(h / 900, 0.7, 1.3);
  const haze = sky.colors[1];
  const tone: Tone = {
    haze: (c, a = 1) => rgba(mix(c, haze, 0.25 + sky.night * 0.15), a),
    night: sky.night,
  };
  g.save();
  g.globalAlpha = clamp(Math.min(p, 1 - p) / 0.12, 0, 1);
  g.translate(x, fy * h);
  g.scale(dir * k, k);
  kind.draw(g, p, t, tone, seed);
  g.restore();
}
