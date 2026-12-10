import { mix, T } from './color.ts';
import type { Decor } from './decor.ts';
import { glow } from './glow.ts';
import { box, type Ctx, M, N, P, type Pt, planeX, planeY } from './iso.ts';
import { lerp, TAU } from './math.ts';

type Crystal = { x: number; y: number; color: string; size: number };
type Root = { x: number; len: number; phase: number };

// The floating rock under a room: corners of the grass slab, a jagged outline down to the tip, crystals and hanging roots.
export type Rock = { L: Pt; R: Pt; B: Pt; tip: Pt; left: Pt[]; right: Pt[]; crystals: Crystal[]; roots: Root[] };

export function makeRock(rand: () => number): Rock {
  const L = P(-M, N + M, -16);
  const R = P(N + M, -M, -16);
  const B = P(N + M, N + M, -16);
  const tip: Pt = [(rand() - 0.5) * 26, B[1] + 125 + rand() * 30];
  const side = (s: Pt): Pt[] =>
    Array.from({ length: 8 }, (_, i) => {
      const k = (i + 1) / 9;
      return [lerp(s[0], tip[0], k ** 0.8) + (rand() - 0.5) * 12, lerp(s[1], tip[1], k ** 1.2) + (rand() - 0.5) * 10];
    });
  const left = side(L);
  const right = side(R);
  const crystals = Array.from({ length: 3 }, () => ({
    x: (rand() - 0.5) * 150,
    y: B[1] + 18 + rand() * 50,
    color: rand() < 0.5 ? '#b69cff' : '#7fe3e0',
    size: 4 + rand() * 4,
  }));
  const roots = Array.from({ length: 6 }, () => ({ x: (rand() - 0.5) * 220, len: 20 + rand() * 40, phase: rand() }));
  return { L, R, B, tip, left, right, crystals, roots };
}

// The soft light behind the island.
export function drawIslandGlow(g: Ctx, night: number): void {
  glow(g, 0, 110, 300, '#ffecd2', 0.1 + 0.12 * night);
}

export function drawRoots(g: Ctx, rock: Rock, t: number): void {
  g.strokeStyle = T('#6d4b37');
  g.lineCap = 'round';
  g.lineWidth = 1.6;
  for (const { x, len, phase } of rock.roots) {
    const y0 = rock.B[1] - Math.abs(x) * 0.45 + 8;
    g.beginPath();
    g.moveTo(x, y0);
    g.quadraticCurveTo(x + Math.sin(t * 0.8 + phase * 6) * 6, y0 + len * 0.6, x + 4 * (phase - 0.5), y0 + len);
    g.stroke();
  }
  g.lineCap = 'butt';
}

function rockPath(g: Ctx, { L, R, B, tip, left, right }: Rock): void {
  g.beginPath();
  g.moveTo(L[0], L[1]);
  for (const [x, y] of left) g.lineTo(x, y);
  g.lineTo(tip[0], tip[1]);
  for (const [x, y] of right.toReversed()) g.lineTo(x, y);
  g.lineTo(R[0], R[1]);
  g.lineTo(B[0], B[1]);
  g.closePath();
}

// A row of grass bumps along the top edge of the slab, on a wall plane.
function grassEdge(g: Ctx): void {
  const len = (N + 2 * M) * 16;
  g.fillRect(0, -6, len, 6);
  for (let u = 3; u < len; u += 7) {
    g.beginPath();
    g.arc(u, -6, 3.4, 0, TAU);
    g.fill();
  }
}

// Rock and grass slab; static, drawn into the office cache.
export function drawIsland(g: Ctx, rock: Rock, night: number): void {
  const { L, tip } = rock;
  rockPath(g, rock);
  const grad = g.createLinearGradient(0, L[1], 0, tip[1]);
  grad.addColorStop(0, T('#a87652'));
  grad.addColorStop(0.5, T('#7a5140'));
  grad.addColorStop(1, T('#4a3340'));
  g.fillStyle = grad;
  g.fill();

  g.save();
  rockPath(g, rock);
  g.clip();
  g.fillStyle = 'rgba(30,10,40,.2)';
  g.fillRect(tip[0] * 0.3, L[1], 260, 300);
  g.strokeStyle = 'rgba(50,25,30,.22)';
  g.lineWidth = 2;
  for (let k = 0; k < 4; k++) {
    const y = L[1] + 30 + k * 26;
    g.beginPath();
    g.moveTo(-200, y);
    g.quadraticCurveTo(0, y + 95, 200, y);
    g.stroke();
  }
  for (const { x, y, color, size: s } of rock.crystals) {
    g.globalCompositeOperation = 'lighter';
    glow(g, x, y, s * 4, color, 0.25 + 0.35 * night);
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(x, y - s * 1.8);
    g.lineTo(x + s * 0.7, y);
    g.lineTo(x, y + s * 0.6);
    g.lineTo(x - s * 0.7, y);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,.55)';
    g.beginPath();
    g.moveTo(x, y - s * 1.8);
    g.lineTo(x + s * 0.3, y - s * 0.2);
    g.lineTo(x, y);
    g.fill();
  }
  g.restore();

  box(g, -M, -M, -16, N + 2 * M, N + 2 * M, 16, { top: '#93d56c', py: '#a06e48', px: '#80553a' });
  g.fillStyle = T('#7cc65a');
  g.save();
  planeY(g, N + M, -M);
  grassEdge(g);
  g.restore();
  g.fillStyle = T('#6bb34d');
  g.save();
  planeX(g, N + M, N + M);
  grassEdge(g);
  g.restore();
}

// Lanterns at three corners of the island.
export const LANTERNS: Pt[] = [
  [-M + 0.35, N + M - 0.35],
  [N + M - 0.35, N + M - 0.35],
  [N + M - 0.35, -M + 0.35],
];

// Flowers and lanterns on the island's front edges. They are in front of everything; static.
export function drawIslandEdge(g: Ctx, decor: Decor, night: number): void {
  for (const f of decor.flowers) {
    const [x, y] = P(f.x, f.y);
    g.strokeStyle = T('#5aa642');
    if (f.tuft) {
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x - 2, y);
      g.lineTo(x - 3, y - 4);
      g.moveTo(x, y);
      g.lineTo(x, y - 5);
      g.moveTo(x + 2, y);
      g.lineTo(x + 3, y - 4);
      g.stroke();
      continue;
    }
    g.lineWidth = 0.8;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x, y - 4);
    g.stroke();
    g.fillStyle = T(f.c);
    g.beginPath();
    g.arc(x, y - 5, 1.8, 0, TAU);
    g.fill();
    g.fillStyle = '#ffe9a0';
    g.fillRect(x - 0.5, y - 5.5, 1, 1);
  }
  for (const [x, y] of LANTERNS) {
    const [lx, ly] = P(x, y);
    g.fillStyle = T('#5c4a5e');
    g.fillRect(lx - 1, ly - 26, 2, 26);
    g.fillStyle = T('#3f3346');
    g.fillRect(lx - 4, ly - 34, 8, 2);
    g.fillStyle = mix('#ffe9a8', '#ffd36b', night);
    g.fillRect(lx - 3, ly - 32, 6, 7);
  }
}
