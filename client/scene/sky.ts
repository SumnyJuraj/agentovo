import { mix, rgba } from './color.ts';
import { glow } from './glow.ts';
import { rng, TAU } from './math.ts';

export type SkyColors = [string, string, string];

// The sky at one hour of the day; `night` is 0 by day and 1 at night.
export type Sky = { hour: number; night: number; colors: SkyColors };

// Gradient stops (top, middle, horizon) at hours of the day.
const SKY: [number, ...SkyColors][] = [
  [0, '#0b1030', '#26215a', '#4a3b7a'],
  [4.5, '#141645', '#3b3270', '#7b5491'],
  [6.3, '#4f5fa8', '#e39ab0', '#ffd1a1'],
  [8, '#7fb7ff', '#b9dcff', '#ffe9d6'],
  [16.5, '#78aef5', '#bcd9ff', '#ffe6cc'],
  [18.6, '#5a5fae', '#f19aa8', '#ffc38a'],
  [20.2, '#24245e', '#5a3f84', '#b06a8f'],
  [22, '#0e1338', '#2a2462', '#4f3e7f'],
  [24, '#0b1030', '#26215a', '#4a3b7a'],
];

function nightAt(h: number): number {
  if (h >= 21 || h < 4.5) return 1;
  if (h < 7.5) return 1 - (h - 4.5) / 3;
  if (h < 17.5) return 0;
  return (h - 17.5) / 3.5;
}

export function skyAt(hour: number): Sky {
  for (let i = 0; i < SKY.length - 1; i++) {
    const a = SKY[i];
    const b = SKY[i + 1];
    if (a && b && hour >= a[0] && hour <= b[0]) {
      const t = (hour - a[0]) / (b[0] - a[0]);
      return { hour, night: nightAt(hour), colors: [mix(a[1], b[1], t), mix(a[2], b[2], t), mix(a[3], b[3], t)] };
    }
  }
  return { hour, night: 1, colors: ['#0b1030', '#26215a', '#4a3b7a'] };
}

const bg = rng(7);
const STARS = Array.from({ length: 170 }, () => ({ x: bg(), y: bg() * 0.75, r: 0.4 + bg() * 1.3, p: bg() * TAU }));
const CLOUDS = Array.from({ length: 7 }, () => ({
  x: bg(),
  y: 0.08 + bg() * 0.4,
  s: 0.6 + bg() * 0.9,
  v: 0.004 + bg() * 0.006,
}));
const FLIES = Array.from({ length: 46 }, () => ({ x: bg(), y: 0.35 + bg() * 0.65, p: bg() * TAU, q: bg() * TAU }));
const MINI = Array.from({ length: 5 }, () => ({ x: bg(), y: 0.15 + bg() * 0.35, s: 0.25 + bg() * 0.3, p: bg() * TAU }));
const PUFFS: [number, number, number][] = [
  [0, 0, 34],
  [32, -12, 28],
  [60, 2, 30],
  [-30, 6, 24],
  [86, 10, 20],
];

let gradKey = '';
let grad: CanvasGradient | null = null;

function skyGradient(g: CanvasRenderingContext2D, h: number, [c0, c1, c2]: SkyColors): CanvasGradient {
  const key = `${h}${c0}${c1}${c2}`;
  if (grad && key === gradKey) return grad;
  grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, c0);
  grad.addColorStop(0.55, c1);
  grad.addColorStop(1, c2);
  gradKey = key;
  return grad;
}

export function drawSky(g: CanvasRenderingContext2D, t: number, w: number, h: number, sky: Sky): void {
  const { hour, night } = sky;
  const [c0, c1] = sky.colors;
  g.fillStyle = skyGradient(g, h, sky.colors);
  g.fillRect(0, 0, w, h);

  for (const s of STARS) {
    const a = night * (0.45 + 0.55 * Math.sin(t * 1.3 + s.p));
    if (a <= 0.03) continue;
    g.fillStyle = `rgba(255,250,235,${a})`;
    g.beginPath();
    g.arc(s.x * w, s.y * h, s.r, 0, TAU);
    g.fill();
  }

  // Sun or moon along an arc over the day or the night.
  const isNight = hour >= 18 || hour < 6;
  const p = isNight ? ((hour + 6) % 24) / 12 : (hour - 6) / 12;
  const bx = w * (0.08 + 0.84 * p);
  const by = h * (0.62 - Math.sin(p * Math.PI) * 0.5);
  if (isNight) {
    glow(g, bx, by, 120, '#cfd8ff', 0.25 * night + 0.05);
    g.fillStyle = '#fff6dc';
    g.beginPath();
    g.arc(bx, by, 26, 0, TAU);
    g.fill();
    g.fillStyle = c0;
    g.beginPath();
    g.arc(bx + 11, by - 7, 23, 0, TAU);
    g.fill();
  } else {
    glow(g, bx, by, 170, '#fff0b8', 0.55);
    g.fillStyle = '#fff3c4';
    g.beginPath();
    g.arc(bx, by, 30, 0, TAU);
    g.fill();
  }

  // Distant small islands.
  g.fillStyle = rgba(mix(c1, '#3a2c5a', 0.45), 0.55);
  for (const m of MINI) {
    const x = m.x * w;
    const y = m.y * h + Math.sin(t * 0.5 + m.p) * 6;
    const s = m.s;
    g.beginPath();
    g.ellipse(x, y, 60 * s, 14 * s, 0, 0, TAU);
    g.fill();
    g.beginPath();
    g.moveTo(x - 58 * s, y);
    g.quadraticCurveTo(x, y + 110 * s, x + 58 * s, y);
    g.fill();
    g.beginPath();
    g.ellipse(x - 14 * s, y - 16 * s, 16 * s, 20 * s, 0, 0, TAU);
    g.fill();
  }

  g.fillStyle = rgba(mix('#ffffff', '#8c7fb8', night * 0.7), 0.55 - night * 0.25);
  for (const c of CLOUDS) {
    const x = (((c.x + t * c.v * 0.1) % 1.3) - 0.15) * w;
    const y = c.y * h;
    for (const [dx, dy, r] of PUFFS) {
      g.beginPath();
      g.arc(x + dx * c.s, y + dy * c.s, r * c.s, 0, TAU);
      g.fill();
    }
  }

  const hills: [number, number, string, number][] = [
    [0.78, 0.07, mix('#a9c7e8', '#3b3470', night), 0.9],
    [0.86, 0.06, mix('#8fbf8a', '#2f2a5e', night), 1.7],
    [0.94, 0.05, mix('#6fae6e', '#241f4d', night), 2.6],
  ];
  for (const [base, amp, col, f] of hills) {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w + 20; x += 20) {
      g.lineTo(x, h * base - Math.sin((x / w) * TAU * f + f * 3) * h * amp - Math.sin((x / w) * 17 + f) * 6);
    }
    g.lineTo(w, h);
    g.fill();
  }

  // Fireflies, brighter at night.
  g.globalCompositeOperation = 'lighter';
  for (const f of FLIES) {
    const x = (f.x + Math.sin(t * 0.13 + f.p) * 0.03) * w;
    const y = (f.y + Math.cos(t * 0.17 + f.q) * 0.03) * h;
    const a = (0.12 + 0.6 * night) * (0.5 + 0.5 * Math.sin(t * 2.4 + f.p * 3));
    glow(g, x, y, 9, '#fff2a0', a * 0.8);
    g.fillStyle = `rgba(255,250,200,${a})`;
    g.fillRect(x - 1, y - 1, 2, 2);
  }
  g.globalCompositeOperation = 'source-over';
}
