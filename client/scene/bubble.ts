import type { VisualAct } from '../rooms.ts';
import { addGlow } from './glow.ts';
import { type Ctx, rrect, SANS } from './iso.ts';
import { TAU } from './math.ts';

type BubbleKind = 'thinking' | 'question' | 'permission' | 'error';

export const ERROR_MS = 3000;

// The bubble a character shows: waiting wins over a recent error, an error over thinking.
export function bubbleFor(act: VisualAct, errorAt: number | null, wall: number): BubbleKind | null {
  if (act.kind === 'asking') return act.variant === 'permission' ? 'permission' : 'question';
  if (errorAt !== null && wall - errorAt < ERROR_MS) return 'error';
  if (act.kind === 'thinking') return 'thinking';
  return null;
}

// The only bubbles above the head: a thought cloud, a "?" or "!" when the agent waits, and an error cross.
export function drawBubble(g: Ctx, kind: BubbleKind, x: number, y: number, t: number): void {
  const by = y - 6 + Math.sin(t * 2.5) * 1.5;
  if (kind === 'thinking') {
    g.fillStyle = 'rgba(255,255,255,.95)';
    g.beginPath();
    g.arc(x + 8, y + 12, 2, 0, TAU);
    g.fill();
    g.beginPath();
    g.arc(x + 12, y + 5, 3, 0, TAU);
    g.fill();
    for (const [dx, dy, rr] of [
      [-8, -6, 8],
      [2, -10, 9],
      [12, -6, 8],
      [2, -2, 8],
    ] as const) {
      g.beginPath();
      g.arc(x + 6 + dx, by + dy - 6, rr, 0, TAU);
      g.fill();
    }
    g.fillStyle = '#8a6c9a';
    const alpha = g.globalAlpha;
    for (let i = 0; i < 3; i++) {
      const p = (((t * 2.5 - i * 0.3) % 1.5) + 1.5) % 1.5;
      g.globalAlpha = alpha * (p < 0.75 ? 1 : 0.3);
      g.beginPath();
      g.arc(x + 1 + i * 6, by - 13, 1.6, 0, TAU);
      g.fill();
    }
    g.globalAlpha = alpha;
    return;
  }
  if (kind === 'error') {
    g.fillStyle = '#e0435a';
    rrect(g, x - 10, by - 22, 20, 18, 7);
    g.fill();
    g.beginPath();
    g.moveTo(x - 3, by - 5);
    g.lineTo(x, by + 1);
    g.lineTo(x + 3, by - 5);
    g.fill();
    g.strokeStyle = '#fff';
    g.lineWidth = 2.2;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x - 3.5, by - 16.5);
    g.lineTo(x + 3.5, by - 9.5);
    g.moveTo(x + 3.5, by - 16.5);
    g.lineTo(x - 3.5, by - 9.5);
    g.stroke();
    g.lineCap = 'butt';
    return;
  }
  const bounce = Math.abs(Math.sin(t * 5)) * 5;
  addGlow(g, x, by - 12 - bounce, 28, '#ffcf6b', 0.5);
  g.fillStyle = '#ffb340';
  rrect(g, x - 12, by - 26 - bounce, 24, 22, 8);
  g.fill();
  g.beginPath();
  g.moveTo(x - 3, by - 5 - bounce);
  g.lineTo(x + 1, by + 2 - bounce);
  g.lineTo(x + 4, by - 5 - bounce);
  g.fill();
  g.fillStyle = '#fff';
  g.font = `700 16px ${SANS}`;
  g.textAlign = 'center';
  g.fillText(kind === 'permission' ? '!' : '?', x, by - 9 - bounce);
}

// A bug that crawls around the feet for a moment after a tool fails; `k` is the seconds since the failure.
export function drawBug(g: Ctx, x: number, y: number, k: number, t: number): void {
  // A circle of 0.75 tiles on the floor around (x, y).
  const a = k * 2.4;
  const bx = x + (Math.cos(a) - Math.sin(a)) * 12;
  const by = y + (Math.cos(a) + Math.sin(a)) * 6;
  g.save();
  g.globalAlpha *= Math.min(1, (ERROR_MS / 1000 - k) * 2);
  g.strokeStyle = '#1f3a1c';
  g.lineWidth = 0.7;
  g.beginPath();
  for (let i = -1; i <= 1; i++) {
    const w = Math.sin(t * 20 + i) * 1.2;
    g.moveTo(bx + i * 2, by);
    g.lineTo(bx + i * 2.6 + w, by - 3);
    g.moveTo(bx + i * 2, by);
    g.lineTo(bx + i * 2.6 - w, by + 3);
  }
  g.stroke();
  g.fillStyle = '#2f6b2a';
  g.beginPath();
  g.ellipse(bx, by, 4, 2.6, 0, 0, TAU);
  g.fill();
  g.fillStyle = '#e0435a';
  g.beginPath();
  g.arc(bx - 1, by - 0.5, 0.8, 0, TAU);
  g.arc(bx + 1.5, by + 0.6, 0.7, 0, TAU);
  g.fill();
  g.fillStyle = '#1f3a1c';
  g.beginPath();
  g.arc(bx + 4, by, 1.6, 0, TAU);
  g.fill();
  g.restore();
}
