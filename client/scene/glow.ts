import { rgba } from './color.ts';
import type { Ctx } from './iso.ts';

const SPRITE = 128;
const sprites = new Map<string, OffscreenCanvas>();
const essentialGlowsOnly = new WeakSet<Ctx>();

export function setEssentialGlowsOnly(g: Ctx, enabled: boolean): void {
  if (enabled) essentialGlowsOnly.add(g);
  else essentialGlowsOnly.delete(g);
}

// A radial falloff per color, drawn once and then scaled, so a glow costs one drawImage and no gradient.
function sprite(color: string): OffscreenCanvas {
  const hit = sprites.get(color);
  if (hit) return hit;
  const c = new OffscreenCanvas(SPRITE, SPRITE);
  const g = c.getContext('2d');
  if (!g) throw new Error('2d context unavailable');
  const r = SPRITE / 2;
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, rgba(color, 1));
  grad.addColorStop(1, rgba(color, 0));
  g.fillStyle = grad;
  g.fillRect(0, 0, SPRITE, SPRITE);
  sprites.set(color, c);
  return c;
}

export function glow(g: Ctx, x: number, y: number, r: number, color: string, a: number, essential = false): void {
  if (a <= 0.01 || (!essential && essentialGlowsOnly.has(g))) return;
  const prev = g.globalAlpha;
  g.globalAlpha = prev * Math.min(a, 1);
  g.drawImage(sprite(color), x - r, y - r, r * 2, r * 2);
  g.globalAlpha = prev;
}

// Runs `draw` in additive `'lighter'` composite mode.
export function withLighter(g: Ctx, draw: () => void): void {
  const prev = g.globalCompositeOperation;
  if (prev !== 'lighter') g.globalCompositeOperation = 'lighter';
  draw();
  if (prev !== 'lighter') g.globalCompositeOperation = prev;
}

// Additive glow, for lights over the scene.
export function addGlow(g: Ctx, x: number, y: number, r: number, color: string, a: number): void {
  if (a <= 0.01 || essentialGlowsOnly.has(g)) return;
  withLighter(g, () => glow(g, x, y, r, color, a));
}

// A four-point sparkle.
export function star4(g: Ctx, x: number, y: number, r: number, color: string, a = 1): void {
  g.fillStyle = rgba(color, a);
  g.beginPath();
  g.moveTo(x, y - r);
  g.quadraticCurveTo(x, y, x + r, y);
  g.quadraticCurveTo(x, y, x, y + r);
  g.quadraticCurveTo(x, y, x - r, y);
  g.quadraticCurveTo(x, y, x, y - r);
  g.fill();
}
