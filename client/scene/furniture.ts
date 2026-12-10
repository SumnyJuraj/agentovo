import type { Activity } from '../../shared/village.ts';
import { dk, lt, T } from './color.ts';
import type { Decor } from './decor.ts';
import { box, type Ctx, MONO, P, planeX, ptext, SANS } from './iso.ts';
import { lerp, TAU } from './math.ts';
import type { Particle } from './particles.ts';

// A drawing step with its depth (x + y of its front corner); the scene sorts these together with the character.
export type Item = [number, () => void];

type Scene = { g: Ctx; t: number; act: Pick<Activity, 'kind' | 'variant'>; decor: Decor; emit: (p: Particle) => void };

function bookshelf({ g, t, act, decor }: Scene): void {
  box(g, 0, 0.5, 0, 0.85, 2.4, 100, '#9c6b45');
  g.save();
  planeX(g, 0.85, 2.9);
  g.fillStyle = T('#6e4529');
  g.fillRect(1.5, 3, 35.4, 94);
  g.fillStyle = T('#b07c50');
  for (const z of [3, 26, 49, 72, 95]) g.fillRect(0, z, 38.4, 3);
  // The book in the character's hands is missing from the shelf.
  const taken = act.kind === 'reading' || act.kind === 'searching' ? Math.floor(t * 0.7) % decor.books.length : -1;
  for (const [i, b] of decor.books.entries()) {
    if (i === taken) continue;
    const z0 = 6 + b.shelf * 23;
    g.fillStyle = T(b.c);
    if (b.lean) {
      g.save();
      g.translate(b.u, z0);
      g.rotate(-0.25);
      g.fillRect(0, 0, b.w, b.h);
      g.restore();
    } else g.fillRect(b.u, z0, b.w, b.h);
    g.fillStyle = 'rgba(255,255,255,.35)';
    g.fillRect(b.u + 0.5, z0 + b.h - 4, b.w - 1, 1);
  }
  g.restore();
  const [px, py] = P(0.42, 1.2, 100);
  g.fillStyle = T('#d9825b');
  g.fillRect(px - 4, py - 7, 8, 7);
  g.fillStyle = T('#6cbf4f');
  for (let k = 0; k < 5; k++) {
    g.beginPath();
    g.ellipse(
      px + (k - 2) * 3.2,
      py - 9 + Math.abs(k - 2) * 1.5 + Math.sin(t + k) * 0.6,
      2.2,
      5,
      (k - 2) * 0.4,
      0,
      TAU,
    );
    g.fill();
  }
  g.strokeStyle = T('#5aa642');
  g.lineWidth = 1.3;
  g.beginPath();
  g.moveTo(px + 3, py - 3);
  g.quadraticCurveTo(px + 9, py + 10, px + 6, py + 24 + Math.sin(t) * 2);
  g.stroke();
}

function pottedPlant({ g, t }: Scene): void {
  box(g, 0.25, 3.15, 0, 0.55, 0.55, 15, '#d9825b');
  const [px, py] = P(0.52, 3.42, 15);
  g.fillStyle = T('#4fae5a');
  for (let k = 0; k < 7; k++) {
    const a = -Math.PI / 2 + (k - 3) * 0.38 + Math.sin(t * 0.9 + k) * 0.05;
    g.beginPath();
    g.ellipse(px + Math.cos(a) * 10, py + Math.sin(a) * 14, 3.2, 9, a + Math.PI / 2, 0, TAU);
    g.fill();
  }
}

function desk({ g, t, act, decor }: Scene): void {
  for (const [x, y] of [
    [0.1, 4.1],
    [1.2, 4.1],
    [0.1, 6.35],
    [1.2, 6.35],
  ] as const) {
    box(g, x, y, 0, 0.15, 0.15, 34, '#8a5a35');
  }
  box(g, 0.05, 5.5, 16, 1.2, 0.85, 18, '#b07c50');
  box(g, 0, 4.0, 34, 1.5, 2.65, 5, '#c48a58');
  box(g, 0.3, 5.15, 39, 0.15, 0.3, 7, '#6d6275');
  box(g, 0.13, 4.3, 46, 0.2, 2.0, 37, '#4a4057');
  g.save();
  planeX(g, 0.33, 6.3);
  g.fillStyle = '#18203a';
  g.fillRect(2, 49, 28, 31);
  g.save();
  g.beginPath();
  g.rect(2, 49, 28, 31);
  g.clip();
  if (act.kind === 'coding') {
    const off = (t * 14) % 4.5;
    for (let i = 0; i < 9; i++) {
      const line = decor.codeLines[(i + Math.floor((t * 14) / 4.5)) % decor.codeLines.length];
      if (!line) continue;
      const [w, ind, c] = line;
      g.fillStyle = c;
      g.fillRect(4 + ind, 77 - i * 4.5 + off - 4.5, w, 1.8);
    }
  } else if (act.kind === 'idle') {
    g.fillStyle = 'rgba(160,180,255,.25)';
    g.font = `600 6px ${SANS}`;
    g.save();
    g.translate(9, 62);
    g.scale(1, -1);
    g.fillText('z z', 0, 0);
    g.restore();
  } else {
    g.fillStyle = 'rgba(140,200,255,.6)';
    g.fillRect(4, 74, 10, 1.6);
    g.fillRect(4, 70, 16, 1.6);
    if (Math.floor(t * 2) % 2) g.fillRect(4, 65, 2.5, 2.5);
  }
  g.restore();
  g.restore();
  box(g, 0.65, 4.85, 39, 0.35, 1.05, 2, '#efe8f6');
  box(g, 0.85, 6.0, 39, 0.22, 0.22, 7, '#f48fb1');
  if (act.kind === 'coding') {
    const [mx, my] = P(0.9, 6.1, 48);
    g.strokeStyle = 'rgba(255,255,255,.5)';
    g.lineWidth = 0.8;
    for (let k = 0; k < 2; k++) {
      g.beginPath();
      g.moveTo(mx + k * 3, my);
      g.quadraticCurveTo(mx + k * 3 + Math.sin(t * 3 + k) * 3, my - 5, mx + k * 3, my - 10);
      g.stroke();
    }
  }
}

const FLASKS: [number, number, string][] = [
  [0.95, 8.0, '#7ee08a'],
  [1.0, 8.45, '#ff9cc2'],
  [0.95, 9.2, '#8fd3ff'],
];

function workbench({ g, t, act, emit }: Scene): void {
  for (const [x, y] of [
    [0.1, 7.5],
    [1.15, 7.5],
    [0.1, 9.45],
    [1.15, 9.45],
  ] as const) {
    box(g, x, y, 0, 0.12, 0.12, 32, '#7a5240');
  }
  box(g, 0, 7.4, 32, 1.35, 2.2, 6, '#9a7058');
  const busy = act.kind === 'terminal';
  box(g, 0.08, 7.55, 38, 0.75, 1.0, 40, { top: '#e0a46e', py: '#c98b5a', px: '#a86f45' });
  box(g, 0.3, 7.75, 78, 0.2, 0.2, 24, '#7f7a8c');
  g.save();
  planeX(g, 0.83, 8.55);
  const [gcx, gcy] = [7.5, 62];
  const rot = t * (busy ? 4 : 0.3);
  g.fillStyle = T('#ffd36b');
  g.beginPath();
  for (let k = 0; k < 16; k++) {
    const a = rot + (k * TAU) / 16;
    const rr = k % 2 ? 7 : 9.2;
    g.lineTo(gcx + Math.cos(a) * rr, gcy + Math.sin(a) * rr);
  }
  g.closePath();
  g.fill();
  g.fillStyle = T('#a86f45');
  g.beginPath();
  g.arc(gcx, gcy, 2.3, 0, TAU);
  g.fill();
  g.fillStyle = '#18203a';
  g.fillRect(1.5, 42, 13, 9);
  ptext(g, busy && Math.floor(t * 3) % 2 ? '>_' : '>', 3, 44.5, `600 5px ${MONO}`, '#8dffb0');
  g.restore();
  for (const [x, y, c] of FLASKS) {
    const [fx, fy] = P(x, y, 38);
    g.fillStyle = 'rgba(230,245,255,.55)';
    g.strokeStyle = 'rgba(80,70,100,.5)';
    g.lineWidth = 0.7;
    g.beginPath();
    g.arc(fx, fy - 4.5, 4.5, 0, TAU);
    g.fill();
    g.stroke();
    g.fillRect(fx - 1.5, fy - 13, 3, 5);
    g.fillStyle = T(c);
    g.beginPath();
    g.arc(fx, fy - 4.5, 4, 0.1, Math.PI - 0.1);
    g.fill();
    if (busy && act.variant === 'test' && Math.random() < 0.08) {
      emit({
        type: 'bubble',
        x: fx + (Math.random() - 0.5) * 2,
        y: fy - 13,
        vy: -18,
        life: 1.1,
        size: 1.2 + Math.random(),
        color: c,
      });
    }
  }
  if (busy && act.variant === 'git') {
    const [sx, sy] = P(0.6, 9.3, 38);
    g.strokeStyle = T('#6d4b37');
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(sx, sy);
    g.lineTo(sx, sy - 14);
    g.moveTo(sx, sy - 6);
    g.lineTo(sx + 5, sy - 12);
    g.moveTo(sx, sy - 9);
    g.lineTo(sx - 5, sy - 15);
    g.stroke();
    g.fillStyle = '#7fe08a';
    for (const [dx, dy] of [
      [0, -15],
      [5, -13],
      [-5, -16],
    ] as const) {
      g.beginPath();
      g.arc(sx + dx, sy + dy, 2, 0, TAU);
      g.fill();
    }
  }
}

function crates({ g }: Scene): void {
  box(g, 1.6, 9.0, 0, 0.75, 0.75, 22, '#d4a373');
  box(g, 2.45, 9.2, 0, 0.6, 0.6, 16, '#c49060');
  box(g, 1.7, 9.1, 22, 0.55, 0.55, 14, '#e0b383');
}

function globe({ g, t, act }: Scene): void {
  box(g, 2.25, 0.75, 0, 0.35, 0.35, 28, '#8a5a35');
  const [gx, gy] = P(2.42, 0.92, 40);
  g.save();
  g.beginPath();
  g.arc(gx, gy, 8, 0, TAU);
  g.fillStyle = T('#7ec8e3');
  g.fill();
  g.clip();
  const rot = t * (act.kind === 'web' ? 1.2 : 0.15);
  g.fillStyle = T('#8fd16b');
  for (let k = 0; k < 4; k++) {
    const x = gx - 12 + ((rot * 8 + k * 7) % 24);
    g.beginPath();
    g.ellipse(x, gy - 3 + k * 2.2, 3.5, 2.2, k, 0, TAU);
    g.fill();
  }
  g.restore();
  g.strokeStyle = T('#c8962e');
  g.lineWidth = 1.3;
  g.beginPath();
  g.arc(gx, gy, 9.5, -1.9, 1.3);
  g.stroke();
}

function telescope({ g }: Scene): void {
  const top = P(3.95, 1.1, 40);
  g.strokeStyle = T('#8a5a35');
  g.lineWidth = 1.6;
  for (const [fx, fy] of [P(3.65, 1.35), P(4.25, 1.3), P(3.95, 0.75)]) {
    g.beginPath();
    g.moveTo(top[0], top[1]);
    g.lineTo(fx, fy);
    g.stroke();
  }
  const a = P(3.6, 1.55, 46);
  const b = P(4.35, 0.6, 72);
  g.strokeStyle = T('#d4a24c');
  g.lineWidth = 5;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(a[0], a[1]);
  g.lineTo(b[0], b[1]);
  g.stroke();
  g.strokeStyle = T('#a87a2c');
  g.lineWidth = 6.5;
  g.beginPath();
  g.moveTo(lerp(a[0], b[0], 0.55), lerp(a[1], b[1], 0.55));
  g.lineTo(lerp(a[0], b[0], 0.6), lerp(a[1], b[1], 0.6));
  g.stroke();
  g.fillStyle = T('#fff2c2');
  g.beginPath();
  g.arc(b[0], b[1], 2.8, 0, TAU);
  g.fill();
  g.lineCap = 'butt';
}

function sideTable({ g }: Scene): void {
  box(g, 8.45, 5.1, 0, 0.5, 0.5, 22, '#9c6b45');
  const [lx, ly] = P(8.7, 5.35, 22);
  g.strokeStyle = T('#6d6275');
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(lx, ly);
  g.lineTo(lx, ly - 18);
  g.stroke();
  g.fillStyle = T('#ffd6a0');
  g.beginPath();
  g.moveTo(lx - 7, ly - 16);
  g.lineTo(lx + 7, ly - 16);
  g.lineTo(lx + 4, ly - 26);
  g.lineTo(lx - 4, ly - 26);
  g.fill();
}

// The cat sleeps on the floor and wakes up when the agent waits for the person.
function cat({ g, t, act }: Scene): void {
  const [cx, cy] = P(3.9, 7.4);
  const alert = act.kind === 'asking';
  g.fillStyle = 'rgba(50,25,60,.18)';
  g.beginPath();
  g.ellipse(cx, cy, 11, 4, 0, 0, TAU);
  g.fill();
  g.fillStyle = T('#f0a35e');
  g.strokeStyle = T('#f0a35e');
  g.lineWidth = 3;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(cx + 8, cy - 2);
  g.quadraticCurveTo(cx + 15, cy - 4 + Math.sin(t * 1.6) * 3, cx + 12, cy - 9 + Math.sin(t * 1.6) * 2);
  g.stroke();
  g.beginPath();
  g.ellipse(cx, cy - 4, 10, 6, 0, 0, TAU);
  g.fill();
  const hy = alert ? cy - 12 : cy - 6;
  g.beginPath();
  g.arc(cx - 8, hy, 5, 0, TAU);
  g.fill();
  g.beginPath();
  g.moveTo(cx - 12, hy - 2);
  g.lineTo(cx - 11, hy - 8);
  g.lineTo(cx - 8, hy - 4);
  g.moveTo(cx - 7, hy - 4);
  g.lineTo(cx - 4, hy - 8);
  g.lineTo(cx - 4, hy - 2);
  g.fill();
  g.fillStyle = T('#d9874a');
  g.fillRect(cx - 2, cy - 9, 2, 5);
  g.fillRect(cx + 3, cy - 9, 2, 5);
  g.strokeStyle = '#3a2440';
  g.lineWidth = 0.8;
  if (alert) {
    g.fillStyle = '#3a2440';
    g.fillRect(cx - 11, hy - 1, 1.2, 1.6);
    g.fillRect(cx - 7, hy - 1, 1.2, 1.6);
  } else {
    g.beginPath();
    g.arc(cx - 10, hy, 1, 0.2, Math.PI - 0.2);
    g.moveTo(cx - 5, hy);
    g.arc(cx - 6, hy, 1, 0.2, Math.PI - 0.2);
    g.stroke();
  }
  g.lineCap = 'butt';
}

// The furniture that moves or can stand in front of the character, with depths for sorting.
export function furniture(s: Scene): Item[] {
  const { g, decor } = s;
  const { chair, arm } = decor.pal;
  const items: Item[] = [
    [2.1, () => bookshelf(s)],
    [3.6, () => pottedPlant(s)],
    [6.0, () => desk(s)],
    [
      7.0,
      () => {
        box(g, 2.12, 5.2, 0, 0.14, 0.14, 20, '#6d6275');
        box(g, 1.88, 4.95, 20, 0.7, 0.7, 5, chair);
      },
    ],
    [7.95, () => box(g, 2.55, 4.95, 22, 0.15, 0.7, 26, chair)],
    [9.1, () => workbench(s)],
    [2.9, () => globe(s)],
    [4.6, () => telescope(s)],
    [
      13.7,
      () => {
        box(g, 7.05, 6.0, 16, 1.15, 0.28, 32, arm);
        box(g, 7.0, 6.1, 16, 0.22, 1.15, 12, arm);
      },
    ],
    [
      13.9,
      () => {
        box(g, 7.05, 6.1, 0, 1.15, 1.15, 16, dk(arm, 0.1));
        box(g, 7.2, 6.3, 16, 0.85, 0.95, 4, lt(arm, 0.2));
      },
    ],
    [14.8, () => box(g, 8.0, 6.1, 16, 0.22, 1.15, 12, arm)],
    [13.6, () => sideTable(s)],
    [11.3, () => cat(s)],
  ];
  if (s.act.kind === 'terminal' && s.act.variant === 'install') items.push([11.6, () => crates(s)]);
  return items;
}
