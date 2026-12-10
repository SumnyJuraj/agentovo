import type { Family } from '../model.ts';
import type { Pose } from '../stations.ts';
import { dk, hsl, light, lt, T } from './color.ts';
import { addGlow, glow, star4 } from './glow.ts';
import { type Ctx, rrect } from './iso.ts';
import { hash, TAU } from './math.ts';

// The Claude Code terminal mascot as voxels. One text cell is 2x2 pixels and a pixel is 1:2 wide to high.
// Grid 18 x 5: body x3-14 (rows 0-3), eyes at x5 and x12 in row 1, arms x1-2 and x15-16 in row 2, legs x4, x6, x11, x13.
const PW = 2.5;
const PH = 5;
const DEPTH = 2.2;
type Rect = [number, number, number, number];
const BODY: Rect[] = [
  [3, 0, 12, 1],
  [3, 1, 2, 1],
  [6, 1, 6, 1],
  [13, 1, 2, 1],
  [3, 2, 12, 2],
];
const EYES: [number, number][] = [
  [5, 1],
  [12, 1],
];
const LEGS = [4, 6, 11, 13];

// Character scale against the room.
export const CHAR_SCALE = 1.55;

// One model look. `lvl`: 1 Haiku, 2 Sonnet, 3 Opus, 4 Fable and Mythos.
export type Tier = { lvl: number; size: number; col: string; aura: number };

const TIERS: Record<Family, Tier> = {
  haiku: { lvl: 1, size: 0.82, col: '#E38A69', aura: 0 },
  sonnet: { lvl: 2, size: 1.0, col: '#D97757', aura: 0 },
  opus: { lvl: 3, size: 1.14, col: '#D4693F', aura: 0.35 },
  fable: { lvl: 4, size: 1.28, col: '#E0592C', aura: 0.6 },
  mythos: { lvl: 4, size: 1.28, col: '#E0592C', aura: 0.6 },
};

export const tierOf = (f: Family): Tier => TIERS[f];

// A helper, the "little Claude": the plain look. Its body has the saturation and lightness of the light peach
// #EE9C7C and a hue from its agent type, so helpers of one type match.
export const helperTier = (type: string, size: number): Tier => ({
  lvl: 2,
  size,
  col: hsl(hash(type) % 360, 75, 71),
  aura: 0,
});

// Height of the head top above the feet, before scaling.
export const charTop = (k: Tier): number => 5 * PH + (k.lvl === 1 ? 8 : k.lvl >= 4 ? 13 : 0);

const gx = (x: number): number => (x - 9) * PW;
const gy = (y: number): number => (y - 5) * PH;

function px(g: Ctx, x: number, y: number, w: number, h: number, color: string | CanvasGradient, dx = 0, dy = 0): void {
  g.fillStyle = color;
  g.fillRect(gx(x) + dx, gy(y) + dy, w * PW, h * PH);
}

// Back and front arm rects in grid cells for a pose.
function arms(pose: Pose, t: number, walking: boolean): [Rect, Rect] {
  const sw = walking ? (Math.sin(t * 11) > 0 ? 0.25 : -0.25) : 0;
  const back: Rect = [1, 2 + sw, 2, 1];
  switch (pose) {
    case 'type': {
      const a = Math.sin(t * 17) > 0 ? 0.35 : 0;
      const b = Math.sin(t * 17 + 2) > 0 ? 0.35 : 0;
      return [
        [1, 2.4 + a, 2, 1],
        [15, 2.4 + b, 2, 1],
      ];
    }
    case 'wave':
      return [back, [15, -1.1 + (Math.sin(t * 9) > 0 ? 0.35 : 0), 1, 2]];
    case 'magnify':
      return [back, [15, 1 + Math.sin(t * 2.6) * 0.25, 2, 1]];
    case 'telescope':
      return [back, [15, 0.2, 2, 1]];
    case 'chalk':
      return [back, [15 + (Math.sin(t * 3) > 0 ? 0.6 : 0), 0.2 + Math.sin(t * 6.3) * 0.3, 2, 1]];
    case 'wand':
      return [back, [15, 0.6 + Math.sin(t * 3) * 0.2, 2, 1]];
    case 'hammer':
      return [back, [15, 1.4 + Math.sin(t * 9) * 0.6, 2, 1]];
    case 'tea':
      return [back, [15, t % 7 < 1.2 ? 1 : 2, 2, 1]];
    case 'chin':
      return [back, [15, 1.4, 1.5, 1]];
    case 'book':
    case 'letter':
      return [
        [2, 2.6, 2, 1],
        [14, 2.6, 2, 1],
      ];
    default:
      return [back, [15, 2 - sw, 2, 1]];
  }
}

function cape(g: Ctx, t: number, walking: boolean, k: Tier): void {
  const fl = Math.sin(t * (walking ? 9 : 2.4)) * (walking ? 2.5 : 1.2);
  g.fillStyle = T(k.lvl >= 4 ? '#2a0d1c' : '#2b2036');
  g.beginPath();
  g.moveTo(gx(3.6), gy(1.2));
  g.lineTo(gx(14.4), gy(1.2));
  g.lineTo(gx(16.3) + fl, gy(4.7));
  g.lineTo(gx(1.7) - fl, gy(4.7));
  g.closePath();
  g.fill();
  g.strokeStyle = T(k.lvl >= 4 ? '#ffbf4a' : '#e0643c');
  g.lineWidth = 1.2;
  g.beginPath();
  g.moveTo(gx(16.3) + fl, gy(4.7));
  g.lineTo(gx(1.7) - fl, gy(4.7));
  g.stroke();
}

export type Character = {
  t: number;
  tier: Tier;
  seed: number;
  pose: Pose;
  face: number;
  walking: boolean;
  sit: boolean;
  glasses: boolean;
  sleep: boolean;
  alpha: number;
};

// Draws the character with its feet at the origin.
export function drawClaude(g: Ctx, o: Character): void {
  const { t, pose, tier: k } = o;
  const col = T(k.col);
  const side = T(dk(k.col, 0.32));
  const top = T(lt(k.col, 0.28));
  const ink = '#1d1218';
  g.save();
  g.globalAlpha *= o.alpha;
  const hover = k.lvl >= 4 && !o.sit ? 6 + Math.sin(t * 2) * 2 : 0;
  if (!o.sit) {
    g.fillStyle = 'rgba(50,25,60,.24)';
    g.beginPath();
    g.ellipse(0, 0, 8 * PW - hover * 0.4, 4.2, 0, 0, TAU);
    g.fill();
  }
  if (o.face < 0) g.scale(-1, 1);
  const bob = o.walking && !hover ? -Math.abs(Math.sin(t * 11)) * 2 : 0;
  g.translate(0, bob - hover + (o.sit ? PH * 0.6 : 0));

  if (k.aura) {
    addGlow(
      g,
      0,
      gy(2),
      30 + k.lvl * 5,
      k.lvl >= 4 ? '#ff8a3d' : '#ff5a2a',
      k.aura * (0.5 + 0.5 * light.night) * (0.4 + 0.15 * Math.sin(t * 3)),
    );
  }
  if (k.lvl >= 3) cape(g, t, o.walking, k);

  const [ab, af] = arms(pose, t, o.walking);
  // Legs: pairs alternate while walking, and sway while hovering.
  const legs = LEGS.map((x, i): Rect => {
    let lift = 0;
    if (o.walking && !hover) lift = (i % 2 === 0) === Math.sin(t * 11) > 0 ? 0.35 : 0;
    if (hover) lift = Math.sin(t * 3 + i) * 0.12;
    return [x, 4 - lift, 1, o.sit ? 0.5 : 1];
  });
  const parts = [...BODY, ...legs, ab, af];
  // Depth: a dark copy shifted back and up, then the front, then light top edges.
  for (const [x, y, w, h] of parts) px(g, x, y, w, h, side, DEPTH, -DEPTH);
  for (const [x, y, w, h] of parts) px(g, x, y, w, h, col);
  const edges: Rect[] = [[3, 0, 12, 1], ab, af];
  for (const [x, y, w] of edges) px(g, x, y, w, 0.16, top);
  const blink = o.sleep || (t + o.seed) % 4.2 < 0.12;
  for (const [ex, ey] of EYES) {
    if (k.lvl >= 4 && !o.sleep) {
      addGlow(g, gx(ex + 0.5), gy(ey + 0.5), 10, '#ffb347', 0.8);
      px(g, ex, ey, 1, 1, '#fff2b0');
    } else if (blink) {
      px(g, ex, ey, 1, 1, col);
      px(g, ex, ey + 0.72, 1, 0.22, ink);
    } else {
      px(g, ex, ey, 1, 1, ink);
      px(g, ex + 0.55, ey + 0.1, 0.3, 0.18, 'rgba(255,255,255,.55)');
    }
  }

  if (k.lvl === 1) {
    // Sprout and pink cheeks.
    const sw = Math.sin(t * 2) * 0.15;
    px(g, 8.75, -0.9, 0.5, 0.9, T('#4f9a3c'));
    px(g, 7.4 + sw, -1.3, 1.4, 0.45, T('#7ccf5a'));
    px(g, 9.2 + sw, -1.55, 1.4, 0.45, T('#7ccf5a'));
    px(g, 3.4, 1.62, 1.2, 0.26, 'rgba(255,110,130,.55)');
    px(g, 13.4, 1.62, 1.2, 0.26, 'rgba(255,110,130,.55)');
  }
  if (k.lvl === 3 && !o.sleep) {
    // Pixel sunglasses.
    px(g, 4, 0.85, 10, 0.18, '#120c16');
    px(g, 4.3, 0.85, 2.4, 0.95, '#120c16');
    px(g, 11.3, 0.85, 2.4, 0.95, '#120c16');
    px(g, 4.7, 1.0, 0.6, 0.16, 'rgba(255,255,255,.75)');
    px(g, 11.7, 1.0, 0.6, 0.16, 'rgba(255,255,255,.75)');
  }
  if (k.lvl >= 4) {
    // Fire crown and a ring of runes.
    for (const [x, ph] of [
      [4.5, 0],
      [8.3, 1.3],
      [12.1, 2.4],
    ] as const) {
      const h = (x === 8.3 ? 2.4 : 1.7) + Math.sin(t * 9 + ph) * 0.35;
      const fg = g.createLinearGradient(0, gy(0), 0, gy(-h));
      fg.addColorStop(0, '#ff4d1a');
      fg.addColorStop(0.55, '#ffb347');
      fg.addColorStop(1, '#fff3b0');
      px(g, x, -h, 1.4, h, fg);
      px(g, x + 0.35, -h - 0.35, 0.7, 0.35, '#fff3b0');
    }
    g.globalCompositeOperation = 'lighter';
    glow(g, 0, gy(-1), 16, '#ffb347', 0.3);
    for (let i = 0; i < 6; i++) {
      const a = t * 1.4 + (i * TAU) / 6;
      star4(g, Math.cos(a) * 26, gy(2.5) + Math.sin(a) * 5, 1.7, '#ffd36b', 0.5 + 0.45 * Math.sin(a));
    }
    g.globalCompositeOperation = 'source-over';
  }
  if (o.glasses && k.lvl <= 2) {
    // Reading glasses.
    g.strokeStyle = '#6b3f1f';
    g.lineWidth = 0.9;
    g.strokeRect(gx(4.6), gy(0.8), 1.8 * PW, 1.4 * PH);
    g.strokeRect(gx(11.6), gy(0.8), 1.8 * PW, 1.4 * PH);
    g.beginPath();
    g.moveTo(gx(6.4), gy(1.3));
    g.lineTo(gx(11.6), gy(1.3));
    g.stroke();
  }

  const hand: [number, number] = [gx(af[0] + af[2]), gy(af[1] + 0.5)];
  if (pose === 'broom') broom(g, hand, t);
  else prop(g, pose, hand, t);
  if (pose === 'book') book(g, 0, gy(3));
  if (pose === 'letter') letter(g, 2, gy(3.2));
  g.restore();
}

function broom(g: Ctx, [x, y]: [number, number], t: number): void {
  const s = Math.sin(t * 6) * 3;
  g.strokeStyle = '#a0703c';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(x - 2, y - 8);
  g.lineTo(x + 8 + s, 0);
  g.stroke();
  g.fillStyle = '#e6c35c';
  g.beginPath();
  g.moveTo(x + 5 + s, -3);
  g.lineTo(x + 15 + s, 2);
  g.lineTo(x + 5 + s, 2);
  g.closePath();
  g.fill();
}

// What the front hand holds.
function prop(g: Ctx, pose: Pose, [x, y]: [number, number], t: number): void {
  if (pose === 'magnify') {
    g.strokeStyle = '#7a4a24';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 4, y - 5);
    g.stroke();
    g.fillStyle = 'rgba(200,235,255,.55)';
    g.strokeStyle = '#c8962e';
    g.lineWidth = 1.6;
    g.beginPath();
    g.arc(x + 7, y - 9, 5, 0, TAU);
    g.fill();
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,.8)';
    g.beginPath();
    g.arc(x + 5.5, y - 10.5, 1.3, 0, TAU);
    g.fill();
  } else if (pose === 'hammer') {
    g.save();
    g.translate(x, y);
    g.rotate(Math.sin(t * 9) * 0.7 - 0.4);
    g.strokeStyle = '#8a5a2b';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, 2);
    g.lineTo(0, -11);
    g.stroke();
    g.fillStyle = '#9aa3b5';
    rrect(g, -4, -14, 8, 4, 1);
    g.fill();
    g.restore();
  } else if (pose === 'chalk') {
    g.fillStyle = '#fffdf2';
    g.fillRect(x + 1, y - 4, 2, 4);
  } else if (pose === 'wand') {
    g.strokeStyle = '#6b3f2a';
    g.lineWidth = 1.8;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 7, y - 10);
    g.stroke();
    addGlow(g, x + 7, y - 10, 10, '#ffe38a', 0.7);
    star4(g, x + 7, y - 10, 2.5 + Math.sin(t * 8) * 0.8, '#fff6c4');
  } else if (pose === 'tea') {
    g.fillStyle = T('#fff3ec');
    rrect(g, x - 1, y - 5, 6, 6, 1.5);
    g.fill();
    g.strokeStyle = T('#fff3ec');
    g.lineWidth = 1.2;
    g.beginPath();
    g.arc(x + 5.5, y - 2, 2, -1.2, 1.2);
    g.stroke();
    g.fillStyle = '#c0703a';
    g.fillRect(x - 0.3, y - 4.5, 4.6, 1.2);
  }
}

function book(g: Ctx, x: number, y: number): void {
  g.fillStyle = '#b5523b';
  g.beginPath();
  g.moveTo(x - 9, y - 4);
  g.lineTo(x - 2, y - 2);
  g.lineTo(x + 5, y - 5);
  g.lineTo(x + 5, y + 1);
  g.lineTo(x - 2, y + 4);
  g.lineTo(x - 9, y + 1);
  g.fill();
  g.fillStyle = '#fffaf0';
  g.beginPath();
  g.moveTo(x - 8, y - 5);
  g.lineTo(x - 2, y - 3);
  g.lineTo(x + 4, y - 6);
  g.lineTo(x + 4, y - 0.5);
  g.lineTo(x - 2, y + 2.5);
  g.lineTo(x - 8, y + 0.5);
  g.fill();
  g.strokeStyle = 'rgba(120,90,90,.5)';
  g.lineWidth = 0.6;
  g.beginPath();
  g.moveTo(x - 2, y - 3);
  g.lineTo(x - 2, y + 2.5);
  for (let i = 0; i < 3; i++) {
    g.moveTo(x - 7, y - 3 + i * 1.6);
    g.lineTo(x - 3, y - 2 + i * 1.6);
    g.moveTo(x - 1, y - 2.5 + i * 1.6);
    g.lineTo(x + 3, y - 4 + i * 1.6);
  }
  g.stroke();
}

function letter(g: Ctx, x: number, y: number): void {
  g.fillStyle = '#fffaf0';
  rrect(g, x - 7, y - 6, 12, 8, 1);
  g.fill();
  g.strokeStyle = 'rgba(150,110,110,.6)';
  g.lineWidth = 0.7;
  g.beginPath();
  g.moveTo(x - 7, y - 6);
  g.lineTo(x - 1, y - 1.5);
  g.lineTo(x + 5, y - 6);
  g.stroke();
  g.fillStyle = '#e0435a';
  g.beginPath();
  g.arc(x - 1, y - 1.5, 1.6, 0, TAU);
  g.fill();
}
