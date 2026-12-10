import { dk, lt, T } from './color.ts';

export type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type Pt = [number, number];

// Tile width and height in pixels, room size in tiles, wall height, island margin in tiles.
export const TW = 32;
export const TH = 16;
export const N = 10;
export const WH = 118;
export const M = 0.9;

export const P = (x: number, y: number, z = 0): Pt => [((x - y) * TW) / 2, ((x + y) * TH) / 2 - z];

export function path(g: Ctx, pts: Pt[]): void {
  g.beginPath();
  for (const [i, [x, y]] of pts.entries()) {
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
}

export function poly(g: Ctx, pts: Pt[], fill: string, stroke: string, lw = 1): void {
  path(g, pts);
  g.fillStyle = fill;
  g.fill();
  g.strokeStyle = stroke;
  g.lineWidth = lw;
  g.stroke();
}

export type BoxColors = { top: string; py: string; px: string };

const OUT = 'rgba(70,40,50,.28)';

// An axis-aligned box in tile units; a single color gets a light top and a dark right side.
export function box(
  g: Ctx,
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  h: number,
  c: string | BoxColors,
): void {
  const s = typeof c === 'string' ? { top: lt(c, 0.14), py: c, px: dk(c, 0.16) } : c;
  poly(g, [P(x, y + d, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x, y + d, z + h)], T(s.py), OUT, 0.7);
  poly(g, [P(x + w, y, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x + w, y, z + h)], T(s.px), OUT, 0.7);
  poly(g, [P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)], T(s.top), OUT, 0.7);
}

// Plane transforms for drawing flat on a wall or the floor. On walls u runs along the wall in pixels and v points up.
// Left wall: u = (yRef - y) * 16.
export function planeX(g: Ctx, x0: number, yRef: number): void {
  const [ox, oy] = P(x0, yRef);
  g.transform(1, -0.5, 0, -1, ox, oy);
}

// Right wall: u = (x - xRef) * 16.
export function planeY(g: Ctx, y0: number, xRef: number): void {
  const [ox, oy] = P(xRef, y0);
  g.transform(1, 0.5, 0, -1, ox, oy);
}

// Floor, in tile units.
export function planeF(g: Ctx): void {
  g.transform(TW / 2, TH / 2, -TW / 2, TH / 2, 0, 0);
}

// Text on a wall plane, where v points up.
export function ptext(
  g: Ctx,
  str: string,
  u: number,
  v: number,
  font: string,
  color: string,
  align: CanvasTextAlign = 'left',
): void {
  g.save();
  g.translate(u, v);
  g.scale(1, -1);
  g.font = font;
  g.fillStyle = color;
  g.textAlign = align;
  g.fillText(str, 0, 0);
  g.restore();
}

export function rrect(g: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

export const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
export const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';
