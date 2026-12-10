import type { Activity, Effort } from '../../shared/village.ts';
import { rgba } from './color.ts';
import { addGlow } from './glow.ts';
import { type Ctx, rrect, SANS } from './iso.ts';
import { TAU } from './math.ts';
import { EFFORT_COLOR, effortLevel } from './particles.ts';

// Effort as 1-5 bars next to the head; the bars pulse while the agent thinks.
export function drawEffortGauge(g: Ctx, x: number, y: number, effort: Effort, t: number, thinking: boolean): void {
  const lvl = effortLevel(effort);
  const c = EFFORT_COLOR[effort];
  g.fillStyle = 'rgba(30,18,40,.72)';
  rrect(g, x - 2, y - 19, 29, 21, 5);
  g.fill();
  g.strokeStyle = rgba(c, 0.7);
  g.lineWidth = 1;
  g.stroke();
  for (let i = 0; i < 5; i++) {
    const h = 4 + i * 3;
    const on = i < lvl;
    const pulse = thinking && on ? 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 8 - i * 0.9)) : 1;
    g.fillStyle = on ? rgba(c, pulse) : 'rgba(255,255,255,.16)';
    g.fillRect(x + 1.5 + i * 5, y - 2 - h, 3.6, h);
  }
  if (lvl >= 4) addGlow(g, x + 12, y - 9, 22, c, thinking ? 0.5 : 0.25);
}

export type BubbleKind = 'thinking' | 'question' | 'permission' | 'error';

const ERROR_MS = 3000;

// The bubble a character shows: waiting wins over a recent error, an error over thinking.
export function bubbleFor(act: Pick<Activity, 'kind' | 'variant'>, errorAt: number, wall: number): BubbleKind | null {
  if (act.kind === 'asking') return act.variant === 'permission' ? 'permission' : 'question';
  if (wall - errorAt < ERROR_MS) return 'error';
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
    for (let i = 0; i < 3; i++) {
      const p = (t * 2.5 - i * 0.3) % 1.5;
      g.globalAlpha = p < 0.75 ? 1 : 0.3;
      g.beginPath();
      g.arc(x + 1 + i * 6, by - 13, 1.6, 0, TAU);
      g.fill();
    }
    g.globalAlpha = 1;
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
