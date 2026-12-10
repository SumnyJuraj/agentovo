import { addGlow } from './glow.ts';
import { type Ctx, P, rrect } from './iso.ts';
import { clamp, ease, lerp, TAU } from './math.ts';

// What leaves through the window when a command ships work: a paper plane for a push, a rocket for a deploy.
export type FlyerKind = 'plane' | 'rocket';

// Seconds of a flight from the computer up to the window, then out into the sky.
export const FLYER_END = 2.6;
const TO_WINDOW = 0.62;

// Draws the flyer `k` seconds into its flight.
export function drawFlyer(g: Ctx, kind: FlyerKind, k: number): void {
  const f = k / FLYER_END;
  const from = P(0.4, 5.3, 70);
  const win = P(3.7, 0, 72);
  const out = P(7, -4, 190);
  const e = ease(Math.min(1, f / TO_WINDOW));
  const e2 = ease(clamp((f - TO_WINDOW) / (1 - TO_WINDOW), 0, 1));
  const x = f < TO_WINDOW ? lerp(from[0], win[0], e) : lerp(win[0], out[0], e2);
  const y = f < TO_WINDOW ? lerp(from[1], win[1], e) - Math.sin(e * Math.PI) * 30 : lerp(win[1], out[1], e2);
  g.save();
  g.translate(x, y);
  g.rotate(-0.45);
  if (kind === 'plane') {
    g.fillStyle = '#ffffff';
    g.strokeStyle = 'rgba(90,80,120,.6)';
    g.lineWidth = 0.6;
    g.beginPath();
    g.moveTo(9, 0);
    g.lineTo(-7, -5);
    g.lineTo(-3, 0);
    g.lineTo(-7, 5);
    g.closePath();
    g.fill();
    g.stroke();
  } else {
    addGlow(g, -9, 0, 9, '#ffb347', 0.8);
    g.fillStyle = '#ff7a3d';
    g.beginPath();
    g.moveTo(-6, -2.5);
    g.lineTo(-11 - Math.random() * 3, 0);
    g.lineTo(-6, 2.5);
    g.fill();
    g.fillStyle = '#f2f2f7';
    rrect(g, -6, -3, 12, 6, 3);
    g.fill();
    g.fillStyle = '#e0435a';
    g.beginPath();
    g.moveTo(6, -3);
    g.quadraticCurveTo(11, 0, 6, 3);
    g.fill();
    g.fillStyle = '#7fc8ff';
    g.beginPath();
    g.arc(1.5, 0, 1.4, 0, TAU);
    g.fill();
  }
  g.restore();
}
