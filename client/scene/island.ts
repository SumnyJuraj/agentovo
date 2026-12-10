import { mix, T } from './color.ts';
import type { Decor } from './decor.ts';
import { glow } from './glow.ts';
import { box, type Ctx, M, N, P, type Pt, planeX, planeY } from './iso.ts';
import { TAU } from './math.ts';
import { drawUnderside, type Rock } from './underside.ts';

// The soft light behind the island.
export function drawIslandGlow(g: Ctx, night: number): void {
  glow(g, 0, 110, 300, '#ffecd2', 0.1 + 0.12 * night);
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

// The underside and the grass slab; static, drawn into the office cache.
export function drawIsland(g: Ctx, rock: Rock, night: number): void {
  drawUnderside(g, rock, night);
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
