import type { Ctx, Pt } from './iso.ts';
import { P } from './iso.ts';
import { ease, lerp, TAU } from './math.ts';

function drawBird(g: Ctx, x: number, y: number, t: number, flip: boolean): void {
  g.save();
  g.translate(x, y);
  if (flip) g.scale(-1, 1);
  const f = Math.sin(t * 22);
  g.fillStyle = '#ffffff';
  g.strokeStyle = 'rgba(120,110,140,.5)';
  g.lineWidth = 0.7;
  g.beginPath();
  g.ellipse(0, 0, 7, 4.2, -0.15, 0, TAU);
  g.fill();
  g.stroke();
  g.beginPath();
  g.arc(6, -3, 3, 0, TAU);
  g.fill();
  g.stroke();
  g.fillStyle = '#f4a340';
  g.beginPath();
  g.moveTo(8.6, -3.4);
  g.lineTo(11.5, -2.6);
  g.lineTo(8.6, -1.8);
  g.fill();
  g.fillStyle = '#3a2440';
  g.fillRect(6.4, -4, 1, 1);
  g.fillStyle = '#f2f0ff';
  g.beginPath();
  g.moveTo(-2, -2);
  g.quadraticCurveTo(-6, -10 * f - 3, 3, -12 * f - 2);
  g.lineTo(3, -1);
  g.fill();
  g.stroke();
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.moveTo(-6, 0);
  g.lineTo(-12, -3);
  g.lineTo(-11, 2);
  g.fill();
  g.restore();
}

// Seconds of the dove's flight: in through the window to the hand, a short stay, out again.
const IN = 1.3;
const STAY = 1.9;
export const DOVE_END = 3.2;
// A dove that only flies out starts here.
export const DOVE_OUT = STAY;

// Draws the dove `k` seconds into its flight; `hand` is where it lands.
export function drawDove(g: Ctx, k: number, hand: Pt, t: number): void {
  const win = P(3.7, 0, 72);
  let x: number;
  let y: number;
  let flip = false;
  if (k < IN) {
    const e = ease(k / IN);
    x = lerp(win[0], hand[0], e);
    y = lerp(win[1], hand[1], e) - Math.sin(e * Math.PI) * 30;
    flip = hand[0] < win[0];
  } else if (k < STAY) {
    x = hand[0];
    y = hand[1] - 10 + Math.sin(k * 10) * 2;
  } else {
    const e = ease((k - STAY) / (DOVE_END - STAY));
    x = lerp(hand[0], win[0] + 80, e);
    y = lerp(hand[1] - 10, win[1] - 90, e);
  }
  drawBird(g, x, y, t, flip);
  if (k < IN) {
    // The letter it carries.
    g.fillStyle = '#fffaf0';
    g.fillRect(x - 3, y + 3, 7, 5);
    g.fillStyle = '#e0435a';
    g.fillRect(x, y + 5, 1.5, 1.5);
  }
}
