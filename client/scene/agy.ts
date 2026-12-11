import type { Pose } from '../stations.ts';
import { type Character, presses, type Tier, turnAround } from './claude.ts';
import { light, mix, rgba } from './color.ts';
import { glow } from './glow.ts';
import type { Ctx, Pt } from './iso.ts';
import { lerp, TAU } from './math.ts';
import { held } from './props.ts';

// Kvapka, the Antigravity character: a soft drop, coral at the upper left, yellow through the middle, green at the
// base and blue along the right, with a curled blue tip. Argon, the strongest model, gets a floating prism in a
// lilac glow and a hover. Drawn in sprite pixels.

export const agyTier: Tier = { lvl: 2, size: 1, col: '#ffce67', aura: 0 };
export const argonTier: Tier = { ...agyTier, lvl: 4 };

// Height of the curl's tip above the feet.
export const AGY_TOP = 31;

const INK = '#30223e';
const FACE_INK = '#221b36';
// Poses that hold something, so the little arms come out.
const HOLDING = new Set<Pose>(['magnify', 'chalk', 'wand', 'broom', 'book', 'letter']);

// A color between its day and its night look.
const lit = (day: string, night: string): string => mix(day, night, light.night);

function ellipse(
  g: Ctx,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  fill: string,
  angle = 0,
  outline = false,
): void {
  g.beginPath();
  g.ellipse(cx, cy, rx, ry, angle, 0, TAU);
  g.fillStyle = fill;
  g.fill();
  if (outline) g.stroke();
}

// The hill of the shoulder flows into the curl; the belly keeps its broad base.
function frontContour(g: Ctx): void {
  g.beginPath();
  g.moveTo(-14.7, -11.2);
  g.bezierCurveTo(-15.4, -18.4, -11.1, -22.4, -4.1, -22.8);
  g.bezierCurveTo(2.4, -23.2, 4.2, -24.4, 7.6, -27.7);
  g.bezierCurveTo(9.8, -29.8, 12.4, -30.4, 14.8, -28.7);
  g.bezierCurveTo(11.9, -28.5, 11.6, -25.4, 12.5, -22.7);
  g.bezierCurveTo(13.5, -19.5, 15.4, -16.3, 15.4, -11.5);
  g.bezierCurveTo(15.5, -3.2, 10.1, -1.6, 1, -1.6);
  g.bezierCurveTo(-8.1, -1.6, -14.1, -2.7, -14.7, -11.2);
  g.closePath();
}

// The seated axes of Claude: `a` runs across the back, `b` toward the keys and `c` up from the seat.
type Point3 = [number, number, number];
const project = ([a, b, c]: Point3): Pt => [(a - b) * 0.82, -(a + b) * 0.41 - c];

const BACK_CURVES: [Point3, Point3, Point3][] = [
  [
    [-15, 3, 12],
    [-13, 6, 17],
    [-9, 6, 20],
  ],
  [
    [-8, 5, 24],
    [-8.5, 5, 29],
    [-13, 4.5, 29.5],
  ],
  [
    [-10, 2, 31.7],
    [-8, -2, 27.5],
    [-3, -4, 23],
  ],
  [
    [2, -5, 21],
    [7, -6.5, 20],
    [10.8, -5.7, 15.7],
  ],
  [
    [15, -4.5, 11],
    [14, -4.5, 4],
    [11, -5, 2],
  ],
  [
    [8, -8, 0],
    [1, -9, 0],
    [-4, -8, 0.8],
  ],
  [
    [-10, -8, 1.2],
    [-14, -4, 3],
    [-14, 1, 8],
  ],
];

function backContour(g: Ctx): void {
  g.beginPath();
  g.moveTo(...project([-14, 1, 8]));
  for (const [c1, c2, end] of BACK_CURVES) g.bezierCurveTo(...project(c1), ...project(c2), ...project(end));
  g.closePath();
}

// The body with its colors, shading and rim, for the front or for the back on the seat.
function body(g: Ctx, seated: boolean, top: boolean): void {
  const side = seated ? -1 : 1;
  const base = g.createLinearGradient(-10 * side, -18, side, -3.2);
  base.addColorStop(0, '#f16963');
  base.addColorStop(0.21, '#fc9069');
  base.addColorStop(0.46, '#ffce67');
  base.addColorStop(0.59, '#f6df72');
  base.addColorStop(0.84, '#a3d578');
  base.addColorStop(1, '#5ebf83');
  const blue = g.createLinearGradient(-4 * side, -10, 10 * side, -18);
  blue.addColorStop(0, 'rgba(95,222,193,0)');
  blue.addColorStop(0.35, 'rgba(102,213,218,.36)');
  blue.addColorStop(0.61, '#68c3ed');
  blue.addColorStop(0.85, '#4d91ed');
  blue.addColorStop(1, '#4075db');

  if (seated) backContour(g);
  else frontContour(g);
  g.fillStyle = base;
  g.fill();
  g.save();
  g.clip();
  g.fillStyle = blue;
  g.fillRect(-24, -36, 48, 44);
  glow(g, -8.5 * side, -2.5, 14, '#3ac074', 0.64, true);
  const shade = g.createLinearGradient(seated ? -5 : 0, -23, seated ? 7 : 0, 2);
  shade.addColorStop(0, 'rgba(255,235,216,0)');
  shade.addColorStop(seated ? 0.46 : 0.62, 'rgba(39,34,84,0)');
  shade.addColorStop(1, seated ? 'rgba(36,30,85,.40)' : 'rgba(37,34,78,.27)');
  g.fillStyle = shade;
  g.fillRect(-24, -36, 48, 44);
  glow(g, seated ? -8 : -8.5, seated ? -20 : -20.3, seated ? 15 : 10, '#fff5db', 0.39, true);
  g.fillStyle = `rgba(35,32,82,${light.night * 0.23})`;
  g.fillRect(-24, -36, 48, 44);
  if (top) glow(g, seated ? -16 : 12, seated ? -21 : -27, 11, '#e2ebff', 0.82, true);
  g.restore();
  g.stroke();
  g.beginPath();
  if (seated) {
    g.moveTo(-14.1, -14.9);
    g.bezierCurveTo(-13.1, -17.5, -10.1, -19.4, -7.2, -19.7);
  } else {
    g.moveTo(-11.8, -16.3);
    g.bezierCurveTo(-10.8, -18.6, -8.4, -19.9, -5.8, -20.2);
  }
  g.strokeStyle = rgba(lit('#fff7de', '#f4f2ff'), lerp(0.71, 0.36, light.night));
  g.lineWidth = 0.95;
  g.stroke();
}

// An arm from the side of the body forward to the keys, down on its key when `press` is 1.
function typingArm(g: Ctx, across: number, press: number, color: string): void {
  const from = project([across * 0.87, -1.5, 9.2]);
  const bend = project([across, 4.5, 8.5]);
  const to = project([across * 0.73, 11, 9.8 - press]);
  g.beginPath();
  g.moveTo(...from);
  g.quadraticCurveTo(...bend, ...to);
  g.strokeStyle = INK;
  g.lineWidth = 3.65;
  g.stroke();
  g.strokeStyle = color;
  g.lineWidth = 2.3;
  g.stroke();
}

function face(g: Ctx, o: Character, thinking: boolean, done: boolean): void {
  const breath = Math.sin(o.t * 2.2);
  const blink = o.sleep || (!done && !thinking && (o.t + 1.8) % 4.6 < 0.115);
  const ey = thinking ? -13.1 : -12.1;
  g.lineWidth = 1.25;
  g.strokeStyle = FACE_INK;
  for (const ex of [-6.6, 4.9]) {
    if (done || blink) {
      g.beginPath();
      g.moveTo(ex - 1.65, ey + 0.5);
      g.quadraticCurveTo(ex, ey - (done ? 2.35 : 0.3), ex + 1.65, ey + 0.5);
      g.stroke();
    } else {
      ellipse(g, ex + (thinking ? 0.7 : 0), ey, 1.23, thinking ? 1.6 : 1.43 - Math.max(0, breath) * 0.15, FACE_INK);
    }
  }
  g.beginPath();
  g.moveTo(-2.2, -8.9);
  g.quadraticCurveTo(-0.65, thinking ? -8.1 : -6.25, 0.95, -8.9);
  g.lineWidth = 1.05;
  g.stroke();
}

// The drop of sweat on the head while thinking.
function sweat(g: Ctx, t: number): void {
  g.save();
  g.translate(-13.5, -21.4 + Math.sin(t * 3) * 0.45);
  g.beginPath();
  g.moveTo(-0.6, -3.3);
  g.bezierCurveTo(-0.9, -1.7, -2.2, -0.5, -2, 0.7);
  g.bezierCurveTo(-1.6, 2.4, 1.1, 2.2, 1.6, 0.6);
  g.bezierCurveTo(1.9, -0.7, 0.4, -2, -0.6, -3.3);
  g.fillStyle = lit('#9fe4ff', '#81b8e3');
  g.fill();
  g.strokeStyle = '#374767';
  g.lineWidth = 0.75;
  g.stroke();
  ellipse(g, -0.7, -0.05, 0.42, 0.62, '#f1faff');
  g.restore();
}

// Argon's prism: a refracted drop floating off the curl, with a bright face and a violet facet.
function prism(g: Ctx, seated: boolean, t: number): void {
  const x = seated ? -4.2 : 16.8;
  const y = (seated ? -30.8 : -33.2) + Math.sin(t * 2.2) * 0.7;
  glow(g, x, y, 8, '#abc0ff', lerp(0.36, 0.48, light.night));
  g.save();
  g.translate(x, y);
  g.beginPath();
  g.moveTo(-0.2, -3.4);
  g.lineTo(2.25, 0.2);
  g.lineTo(0.65, 2.6);
  g.lineTo(-1.5, 1.65);
  g.lineTo(-2.15, 0.25);
  g.closePath();
  g.fillStyle = '#d7eaff';
  g.fill();
  g.strokeStyle = '#675794';
  g.lineWidth = 0.7;
  g.stroke();
  g.beginPath();
  g.moveTo(1.95, 0.2);
  g.lineTo(0.6, 2.2);
  g.lineTo(-0.2, 0.45);
  g.closePath();
  g.fillStyle = '#a292ec';
  g.fill();
  ellipse(g, -3.4, 3.2, 0.63, 0.63, '#e8e4ff');
  g.restore();
}

function front(g: Ctx, o: Character, step: number): void {
  const thinking = o.pose === 'chin';
  const done = o.pose === 'cheer';
  const green = lit('#88bb68', '#609868');
  const teal = lit('#59aec8', '#468aab');
  const indigo = lit('#5487d6', '#4868af');
  g.lineWidth = 0.88;
  g.strokeStyle = INK;
  ellipse(g, -6.8 + step * 0.6, -1.75 + Math.min(0, step) * 1.1, 2.7, 1.7, green, -0.12, true);
  ellipse(g, 6 - step * 0.6, -1.75 - Math.max(0, step) * 1.1, 2.55, 1.65, teal, 0.12, true);
  if (o.walking || done || HOLDING.has(o.pose)) {
    const armY = done ? -14.2 : -7.6;
    ellipse(g, -14.25, armY + step * 1.1, 2.35, 1.55, green, done ? 0.6 : -0.4, true);
    ellipse(g, 14.55, armY - step * 1.1, 2.35, 1.55, indigo, done ? -0.6 : 0.4, true);
  }
  body(g, false, o.tier.lvl >= 4);
  face(g, o, thinking, done);
  if (thinking) {
    g.strokeStyle = INK;
    g.lineWidth = 0.78;
    ellipse(g, 4.5, -7.2, 1.95, 1.25, teal, -0.52, true);
    sweat(g, o.t);
  }
  held(g, o.pose, [15.5, -8], [0, -3.5], o.t);
}

// Kvapka at the desk from behind, the middle of its seat at the origin, its arms forward on the keys.
function back(g: Ctx, o: Character): void {
  const [far, near] = presses(o.pose, o.t, o.age);
  typingArm(g, 13.8, far, lit('#e1a66d', '#a9795a'));
  g.lineWidth = 0.88;
  g.strokeStyle = INK;
  body(g, true, o.tier.lvl >= 4);
  typingArm(g, -13.8, near, lit('#5487d6', '#4868af'));
}

// Draws Kvapka with its feet at the origin, or the middle of its seat once it sits.
export function drawAgy(g: Ctx, o: Character): void {
  const { t } = o;
  const top = o.tier.lvl >= 4;
  const up = 1 - o.sit;
  const step = o.walking ? Math.sin(t * 9) : 0;
  g.save();
  g.globalAlpha *= o.alpha;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  ellipse(g, 0, 0, top ? 12 : 15.2, top ? 2.5 : 3.25, `rgba(46,27,62,${(top ? 0.17 : 0.23) * up})`);
  const hover = top ? 4.5 + Math.sin(t * 2.6) * 1.1 : 0;
  const lift = hover + Math.abs(step) * (top ? 0.5 : 1.65) + (o.pose === 'cheer' ? 0.9 : 0);
  g.translate(0, -lift * up);
  const seated = turnAround(g, o);
  if (!seated) {
    g.translate(0, 3 * o.sit);
    const stretch = o.walking ? Math.abs(step) * 0.11 - 0.056 : Math.sin(t * 2.2) * 0.023;
    g.scale(1 - stretch * 0.75, 1 + stretch);
  }
  if (top) glow(g, seated ? -4 : 2, -16, 25, '#9aafff', lerp(0.33, 0.4, light.night));
  if (seated) back(g, o);
  else front(g, o, step);
  if (top) prism(g, seated, t);
  g.restore();
}
