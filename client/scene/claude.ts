import type { Family } from '../model.ts';
import type { Pose } from '../stations.ts';
import { dk, hsl, light, lt, T } from './color.ts';
import { addGlow, glow, star4 } from './glow.ts';
import { type Ctx, type Pt, path, poly } from './iso.ts';
import { hash, TAU } from './math.ts';
import { book, broom, letter, prop } from './props.ts';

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
const LEGS: Span[] = [
  [4, 1],
  [6, 1],
  [11, 1],
  [13, 1],
];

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
export const charTop = (k: Tier): number => 5 * PH + (k.lvl === 1 ? 8 : k.lvl >= 4 ? 12 : 0);

const gx = (x: number): number => (x - 9) * PW;
const gy = (y: number): number => (y - 5) * PH;

function px(g: Ctx, x: number, y: number, w: number, h: number, color: string | CanvasGradient, dx = 0, dy = 0): void {
  g.fillStyle = color;
  g.fillRect(gx(x) + dx, gy(y) + dy, w * PW, h * PH);
}

// How far the two hands press the keys down, in rows, for a pose at the keyboard: the back hand, then the front one.
// `age` is the seconds since the pose began.
function presses(pose: Pose, t: number, age: number): [number, number] {
  if (pose === 'type') return [Math.sin(t * 17) > 0 ? 0.35 : 0, Math.sin(t * 17 + 2) > 0 ? 0.35 : 0];
  if (pose === 'tap') return [0, age > 0.3 && age < 0.55 ? 0.35 : 0];
  return [0, 0];
}

// Back and front arm rects in grid cells for a pose.
function arms(pose: Pose, t: number, age: number, walking: boolean): [Rect, Rect] {
  const sw = walking ? (Math.sin(t * 11) > 0 ? 0.25 : -0.25) : 0;
  const back: Rect = [1, 2 + sw, 2, 1];
  switch (pose) {
    case 'still':
    case 'tap':
    case 'type': {
      const [a, b] = presses(pose, t, age);
      return [
        [1, 2.4 + a, 2, 1],
        [15, 2.4 + b, 2, 1],
      ];
    }
    case 'wave':
      return [back, [15, -1.1 + (Math.sin(t * 9) > 0 ? 0.35 : 0), 1, 2]];
    case 'cheer': {
      const up = Math.sin(t * 10) > 0 ? 0.4 : 0;
      return [
        [2, -1.2 + up, 1, 2],
        [15, -0.8 - up, 1, 2],
      ];
    }
    case 'point':
      return [back, [15, 0.3 + Math.sin(t * 2) * 0.1, 2.6, 1]];
    case 'magnify':
      return [back, [15, 1 + Math.sin(t * 2.6) * 0.25, 2, 1]];
    case 'telescope':
      return [back, [15, 0.2, 2, 1]];
    case 'chalk':
      return [back, [15 + (Math.sin(t * 3) > 0 ? 0.6 : 0), 0.2 + Math.sin(t * 6.3) * 0.3, 2, 1]];
    case 'wand':
      return [back, [15, 0.6 + Math.sin(t * 3) * 0.2, 2, 1]];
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

// An edge of the cape across the sprite grid: its left end, its right end and its row.
type Edge = [number, number, number];

// The cape of the larger looks: a dark sheet from its plain edge to the edge with the colored trim.
function cape(g: Ctx, k: Tier, [l0, r0, y0]: Edge, [l1, r1, y1]: Edge): void {
  path(g, [
    [gx(l0), gy(y0)],
    [gx(r0), gy(y0)],
    [gx(r1), gy(y1)],
    [gx(l1), gy(y1)],
  ]);
  g.fillStyle = T(k.lvl >= 4 ? '#2a0d1c' : '#2b2036');
  g.fill();
  g.strokeStyle = T(k.lvl >= 4 ? '#ffbf4a' : '#e0643c');
  g.lineWidth = 1.2;
  g.beginPath();
  g.moveTo(gx(l1), gy(y1));
  g.lineTo(gx(r1), gy(y1));
  g.stroke();
}

// The warm glow around the larger looks, centered at height `y`.
function aura(g: Ctx, t: number, k: Tier, y: number): void {
  if (!k.aura) return;
  const color = k.lvl >= 4 ? '#ff8a3d' : '#ff5a2a';
  addGlow(g, 0, y, 30 + k.lvl * 5, color, k.aura * (0.5 + 0.5 * light.night) * (0.4 + 0.15 * Math.sin(t * 3)));
}

// Haiku's sprout on the head.
function sprout(g: Ctx, t: number): void {
  const sw = Math.sin(t * 2) * 0.15;
  px(g, 8.75, -0.9, 0.5, 0.9, T('#4f9a3c'));
  px(g, 7.4 + sw, -1.3, 1.4, 0.45, T('#7ccf5a'));
  px(g, 9.2 + sw, -1.55, 1.4, 0.45, T('#7ccf5a'));
}

// Fable's halo, a ring of light that floats over the head, and its ring of runes around the body. `top` is the
// height of the head's top.
function halo(g: Ctx, t: number, top: number): void {
  const y = top - 6.5 + Math.sin(t * 2.2) * 0.8;
  // A dark rim under the gold keeps the ring clear against a light wall. The near half is the brighter one.
  const arcs: [number, string, string][] = [
    [Math.PI, '#b0611c', '#f0a53a'],
    [0, '#c9812a', '#ffd95e'],
  ];
  for (const [from, rim, gold] of arcs) {
    const strokes: [number, string][] = [
      [2.6, rim],
      [1.5, gold],
    ];
    for (const [width, color] of strokes) {
      g.lineWidth = width;
      g.strokeStyle = color;
      g.beginPath();
      g.ellipse(0, y, 8.5, 3.4, 0, from, from + Math.PI);
      g.stroke();
    }
  }
  g.globalCompositeOperation = 'lighter';
  glow(g, 0, y, 14, '#ffb347', 0.3);
  const spark = t * 1.8;
  star4(g, Math.cos(spark) * 8.5, y + Math.sin(spark) * 3.4, 2.2, '#fff6c4', 0.9);
  for (let i = 0; i < 6; i++) {
    const a = t * 1.4 + (i * TAU) / 6;
    star4(g, Math.cos(a) * 26, top + 2.5 * PH + Math.sin(a) * 5, 1.7, '#ffd36b', 0.5 + 0.45 * Math.sin(a));
  }
  g.globalCompositeOperation = 'source-over';
}

// Half the depth of the body from back to chest, in sprite pixels.
const HALF = 5;
// How far forward of the middle of the seat the hands are on the keys, in sprite pixels.
const REACH = 11;
// A length along a floor axis of the room is this much shorter on screen than the same length upright.
const AXIS = 0.82;

// A point of the seated character on screen, from the middle of its seat. `a` runs across its back to the right,
// `b` away from the viewer and `c` up, in sprite pixels.
const iso = (a: number, b: number, c: number): Pt => [(a - b) * AXIS, (-(a + b) * AXIS) / 2 - c];

// Puts the sprite grid upright across the seated character at depth `b`, its body's bottom row on the seat.
function plane(g: Ctx, b: number): void {
  const [x, y] = iso(0, b, 0);
  g.transform(AXIS, -AXIS / 2, 0, 1, x, y + PH);
}

type Span = [number, number];
type Shade = { back: string; side: string; top: string; edge: string };

export type SpriteShape = {
  body: Rect[];
  legs: Span[];
  eyes: [number, number][];
  trim: [Rect, string][];
  back: { across: Span; height: Span; depth: Span; color?: string }[];
  top: number;
};

function bodyShade(color: string): Shade {
  return { back: T(color), side: T(lt(color, 0.14)), top: T(lt(color, 0.28)), edge: T(dk(color, 0.32)) };
}

// A beam of the seated character: the rectangle `a` by `c` at depth b0, drawn out to depth b1, where it ends `da`
// further across and `dc` higher. The viewer sees its left side, its top and its near end.
function beam(g: Ctx, [a0, a1]: Span, [c0, c1]: Span, [b0, b1]: Span, s: Shade, da = 0, dc = 0): void {
  const face = (pts: Pt[], fill: string) => poly(g, pts, fill, s.edge, 0.45);
  face([iso(a0, b0, c0), iso(a0 + da, b1, c0 + dc), iso(a0 + da, b1, c1 + dc), iso(a0, b0, c1)], s.side);
  face([iso(a0, b0, c1), iso(a1, b0, c1), iso(a1 + da, b1, c1 + dc), iso(a0 + da, b1, c1 + dc)], s.top);
  face([iso(a0, b0, c0), iso(a1, b0, c0), iso(a1, b0, c1), iso(a0, b0, c1)], s.back);
}

// The seated character from behind, the middle of its seat at the origin: a box that faces the left wall, its legs
// out of sight under it and its hands forward on the keys.
function drawBack(g: Ctx, o: Character, shape: SpriteShape | undefined): void {
  const { t, tier: k } = o;
  const shade = bodyShade(k.col);
  const [far, near] = presses(o.pose, t, o.age);
  // An arm along the side of the body out to the keys, its hand `inward` of its shoulder and `press` rows down.
  const arm = (a: Span, inward: number, press: number) =>
    beam(g, a, [7, 12], [-HALF, REACH], shade, inward, 3 - press * PH);
  aura(g, t, k, -2 * PH);
  arm([gx(15), gx(17)], -3, far);
  if (shape) {
    for (const part of shape.back) {
      beam(
        g,
        [gx(part.across[0]), gx(part.across[1])],
        part.height,
        part.depth,
        part.color ? bodyShade(part.color) : shade,
      );
    }
  } else {
    beam(g, [gx(3), gx(15)], [0, 4 * PH], [-HALF, HALF], shade);
  }
  if (k.lvl >= 3) {
    g.save();
    plane(g, -HALF);
    cape(g, k, [3.3, 14.7, 4], [5.2, 12.8, 0.9]);
    g.restore();
  }
  arm([gx(1), gx(3)], 3, near);
  if (k.lvl === 1) {
    g.save();
    plane(g, 0);
    sprout(g, t);
    g.restore();
  }
  if (k.lvl >= 4) halo(g, t, -4 * PH);
}

export type Character = {
  t: number;
  tier: Tier;
  seed: number;
  pose: Pose;
  face: number;
  walking: boolean;
  // How far it has sat down: 0 stands, 1 sits with its legs folded.
  sit: number;
  glasses: boolean;
  sleep: boolean;
  alpha: number;
  // Seconds since the pose began.
  age: number;
  // Its seat faces away from the viewer: it turns its back to the viewer as it sits down.
  back: boolean;
};

// Draws the character with its feet at the origin, or the middle of its seat once it sits.
export function drawSprite(g: Ctx, o: Character, shape?: SpriteShape): void {
  const { t, pose, tier: k } = o;
  const col = T(k.col);
  const side = T(dk(k.col, 0.32));
  const top = T(lt(k.col, 0.28));
  const ink = '#1d1218';
  // 1 faces the viewer and -1 shows the back; between them the character turns around.
  const turn = o.back ? Math.cos(Math.PI * o.sit) : 1;
  g.save();
  g.globalAlpha *= o.alpha;
  const hover = k.lvl >= 4 && pose !== 'telescope' ? (6 + Math.sin(t * 2) * 2) * (1 - o.sit) : 0;
  if (o.sit < 1) {
    g.fillStyle = `rgba(50,25,60,${0.24 * (1 - o.sit)})`;
    g.beginPath();
    g.ellipse(0, 0, 8 * PW - hover * 0.4, 4.2, 0, 0, TAU);
    g.fill();
  }
  const bob = o.walking && !hover ? -Math.abs(Math.sin(t * 11)) * 2 : 0;
  const jump = pose === 'cheer' ? -Math.abs(Math.sin(t * 8)) * 7 : 0;
  g.translate(0, bob + jump - hover);
  if (turn < 0) {
    g.scale(o.face > 0 ? turn : -turn, 1);
    drawBack(g, o, shape);
    g.restore();
    return;
  }
  g.scale(o.face < 0 ? -turn : turn, 1);
  // Taller models crouch to meet the eyepiece.
  if (pose === 'telescope' && k.size > 1) g.scale(1, 1 / k.size);
  g.translate(0, PH * 0.6 * o.sit);

  aura(g, t, k, gy(2));
  if (k.lvl >= 3) {
    // The hem flutters, more while walking.
    const fl = (Math.sin(t * (o.walking ? 9 : 2.4)) * (o.walking ? 2.5 : 1.2)) / PW;
    cape(g, k, [3.6, 14.4, 1.2], [1.7 - fl, 16.3 + fl, 4.7]);
  }

  const [ab, af] = arms(pose, t, o.age, o.walking);
  // Legs: pairs alternate while walking, and sway while hovering.
  const legs = (shape?.legs ?? LEGS).map(([x, w], i): Rect => {
    let lift = 0;
    if (o.walking && !hover) lift = (i % 2 === 0) === Math.sin(t * 11) > 0 ? 0.35 : 0;
    if (hover) lift = Math.sin(t * 3 + i) * 0.12;
    return [x, 4 - lift, w, 1 - o.sit / 2];
  });
  const parts = [...(shape?.body ?? BODY), ...legs, ab, af];
  // Depth: a dark copy shifted back and up, then the front, then light top edges.
  for (const [x, y, w, h] of parts) px(g, x, y, w, h, side, DEPTH, -DEPTH);
  for (const [x, y, w, h] of parts) px(g, x, y, w, h, col);
  const edges: Rect[] = [...(shape?.body ?? [[3, 0, 12, 1]]), ab, af];
  for (const [x, y, w] of edges) px(g, x, y, w, 0.16, top);
  for (const [[x, y, w, h], color] of shape?.trim ?? []) px(g, x, y, w, h, T(color));
  const blink = o.sleep || (t + o.seed) % 4.2 < 0.12;
  for (const [ex, ey] of shape?.eyes ?? EYES) {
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
    sprout(g, t);
    // Pink cheeks.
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
  if (k.lvl >= 4) halo(g, t, gy(0));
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
