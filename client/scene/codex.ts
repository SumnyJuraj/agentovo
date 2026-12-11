import { type Character, presses, type Tier, turnAround } from './claude.ts';
import { dk, light, lt, T } from './color.ts';
import { glow } from './glow.ts';
import { type Ctx, type Pt, path, rrect } from './iso.ts';
import { TAU } from './math.ts';
import { held } from './props.ts';

// Puff, the Codex character: a periwinkle toy robot with a cloud head and a terminal screen for a face. Astra, the
// strongest model, gets mint screen ink, a drifting comet and a low hover. Drawn in sprite pixels.

export const codexTier: Tier = { lvl: 2, size: 1, col: '#828fdf', aura: 0 };
export const astraTier: Tier = { ...codexTier, lvl: 4 };

// Height of the head top above the feet.
export const CODEX_TOP = 25;

const INK = '#4d568c';
const CLOUD = '#a4aff3';
const SHELL = '#828fdf';
const STEP = 1.65;

// A closed outline; its last point joins its first.
type Outline = [Pt, ...Pt[]];

// Clockwise, with three uneven cloud crests and a tucked-under chin.
const HEAD: Outline = [
  [-14, -17],
  [-13, -17],
  [-13, -19],
  [-11, -19],
  [-11, -21],
  [-7, -21],
  [-7, -20],
  [-5, -20],
  [-5, -23],
  [-2.5, -23],
  [-2.5, -24.4],
  [3, -24.4],
  [3, -23],
  [5.4, -23],
  [5.4, -20],
  [7.6, -20],
  [7.6, -21.4],
  [11, -21.4],
  [11, -20],
  [12.4, -20],
  [12.4, -19],
  [14, -19],
  [14, -17],
  [15, -17],
  [15, -13],
  [14, -13],
  [14, -11],
  [12, -11],
  [12, -9],
  [9, -9],
  [9, -8],
  [-9, -8],
  [-9, -9],
  [-12, -9],
  [-12, -10],
  [-14, -10],
  [-14, -12],
  [-15, -12],
  [-15, -15],
  [-14, -15],
];

const TORSO: Outline = [
  [-6, -8],
  [6, -8],
  [7, -7],
  [7, -4],
  [6, -3],
  [-6, -3],
  [-7, -4],
  [-7, -7],
];

const BOOT: Outline = [
  [-2, -4.5],
  [2, -4.5],
  [2, -3],
  [2.8, -2.4],
  [2.8, -0.8],
  [2, 0],
  [-2, 0],
  [-2.7, -0.8],
  [-2.7, -2.4],
  [-2, -3],
];

const MITTEN: Outline = [
  [-1.6, 0],
  [1.1, 0],
  [2, 1],
  [2, 3.2],
  [1.2, 4],
  [-1, 4],
  [-1.6, 3.3],
];

// The raised arm of the thinking pose, from the shoulder of the hanging mitten to the cheek.
const THINKING_ARM: Outline = [
  [6, -6.6],
  [8.6, -7.2],
  [12.1, -8.4],
  [13, -9.7],
  [12.5, -11.2],
  [14.2, -12],
  [15.9, -9.5],
  [14.7, -7],
  [9.4, -5.7],
  [6.9, -5.25],
];

const CHIN: Pt[] = [
  [-13, -11.9],
  [-10, -10.6],
  [-7, -9.6],
  [8, -9.6],
  [12.2, -11],
  [13.8, -12.6],
  [13.8, -11.3],
  [11.6, -10.7],
  [11.6, -9.35],
  [8.8, -9.35],
  [8.8, -8.35],
  [-8.8, -8.35],
  [-8.8, -9.35],
  [-11.8, -9.35],
  [-11.8, -10.35],
  [-13.7, -10.35],
  [-13.7, -12],
];

const CREST: Pt[] = [
  [-4.65, -22.6],
  [-2.15, -22.6],
  [-2.15, -24.02],
  [2.7, -24.02],
  [2.7, -22.9],
  [4.1, -22.9],
  [4.1, -21.7],
  [-0.5, -21.7],
  [-0.5, -20.5],
  [-4.65, -20.5],
];

const BACK_CHIN: Pt[] = [
  [-13.6, -11.5],
  [-11.6, -11.5],
  [-11.6, -10.7],
  [-8.7, -10.7],
  [-8.7, -10],
  [9, -10],
  [9, -10.6],
  [11.6, -10.6],
  [11.6, -9.35],
  [8.7, -9.35],
  [8.7, -8.35],
  [-8.7, -8.35],
  [-8.7, -9.35],
  [-11.65, -9.35],
  [-11.65, -10.35],
  [-13.6, -10.35],
];

const BACK_CREST: Pt[] = [
  [-7.5, -18.3],
  [-5.5, -18.3],
  [-5.5, -20.2],
  [-3.6, -20.2],
  [-3.6, -22.4],
  [1.9, -22.4],
  [1.9, -21.2],
  [4.1, -21.2],
  [4.1, -20.1],
  [-1.6, -20.1],
  [-1.6, -18.8],
  [-4.3, -18.8],
  [-4.3, -17.5],
  [-7.5, -17.5],
];

const COMET_TAIL: Pt[] = [
  [-1, 1],
  [2.8, -2.2],
  [8.4, -3.4],
  [4.1, -0.9],
  [0.4, 2.5],
];

const COMET_STAR: Pt[] = [
  [0, -3.1],
  [1.1, -1.1],
  [3.2, 0],
  [1.1, 1.1],
  [0, 3.1],
  [-1, 1.1],
  [-3.1, 0],
  [-1, -1.1],
];

// A color lit by `amount` toward white, or shaded toward black when negative, then dimmed by the night.
const tint = (color: string, amount = 0): string => T(amount >= 0 ? lt(color, amount) : dk(color, -amount));

function shape(g: Ctx, pts: Pt[], fill: string, stroke?: string, weight = 0.55): void {
  path(g, pts);
  g.fillStyle = fill;
  g.fill();
  if (!stroke) return;
  g.strokeStyle = stroke;
  g.lineWidth = weight;
  g.stroke();
}

function round(g: Ctx, x: number, y: number, w: number, h: number, r: number, color: string): void {
  rrect(g, x, y, w, h, r);
  g.fillStyle = color;
  g.fill();
}

function rect(g: Ctx, x: number, y: number, w: number, h: number, color: string): void {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}

// Extrudes an outline by `shift`. `face` places each point and `direction` points away from the viewer in the
// outline's own plane, so the visible sides are the same once the seated view skews that plane.
function volume(g: Ctx, pts: Outline, face: (p: Pt) => Pt, shift: Pt, direction: Pt, color: string): void {
  const far = ([x, y]: Pt): Pt => [x + shift[0], y + shift[1]];
  const edge = tint(INK);
  const side = tint(color, -0.22);
  const cap = tint(color, 0.32);
  shape(g, pts.map(face).map(far), side, edge);
  for (const [i, a] of pts.entries()) {
    const b = pts[i + 1] ?? pts[0];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    if (dy * direction[0] - dx * direction[1] <= 0) continue;
    const facet = dx > 0 ? cap : side;
    shape(g, [face(a), far(face(a)), far(face(b)), face(b)], facet, facet, 0.26);
  }
  shape(g, pts.map(face), tint(color), edge);
}

function frontPart(g: Ctx, pts: Outline, color: string, depth = STEP): void {
  volume(g, pts, (p) => p, [depth, -depth], [1, -1], color);
}

// The `>` of the prompt as a chevron of cells. Diagonal cells overlap so it stays joined at small sizes.
function prompt(g: Ctx, x: number, y: number, size: number, color: string): void {
  for (const [row, col] of [0, 1, 2, 1, 0].entries()) {
    rect(g, x + col * size * 0.74, y + row * size * 0.76, size, size, color);
  }
}

function screen(g: Ctx, o: Character, thinking: boolean, top: boolean): void {
  const { t } = o;
  round(g, -10.6, -18.3, 21.2, 9.5, 3.75, tint('#d3d9ff'));
  round(g, -10.3, -18.2, 20.6, 8.9, 3.5, tint('#555c9f'));
  round(g, -9.55, -17.65, 19.1, 7.7, 2.85, '#20274b');
  round(g, -8.1, -17.05, 6.4, 0.8, 0.4, '#59658c');
  // The screen lights its own glass at night.
  g.save();
  rrect(g, -9.35, -17.5, 18.7, 7.4, 2.75);
  g.clip();
  glow(g, -2.2, -13.6, 5.7, '#84cfff', light.night * 0.28, true);
  g.restore();
  const ink = top ? '#bdffe9' : '#b4e6ff';
  prompt(g, -5.3, -16.25, 1.25, ink);
  const dots = thinking ? Math.floor(t * 3) % 4 : 0;
  for (let i = 0; i < dots; i++) rect(g, -0.6 + i * 1.65, -12.35, 0.8, 0.85, ink);
  if (!o.sleep && (thinking || t % 1 < 0.7)) rect(g, -0.6 + dots * 1.65, -12.45, 2.7, 0.95, ink);
  const cheek = tint('#f0b3d9');
  round(g, -13.1, -13.25, 2.4, 1.2, 0.6, cheek);
  round(g, 10.7, -13.25, 2.4, 1.2, 0.6, cheek);
}

function mitten(g: Ctx, x: number, y: number, flip: number): void {
  g.save();
  g.translate(x, y);
  g.scale(flip, 1);
  frontPart(g, MITTEN, '#919de7', 0.85);
  round(g, -0.85, 1.2, 1.8, 0.75, 0.35, tint('#bfc8fa'));
  g.restore();
}

function front(g: Ctx, o: Character, top: boolean): void {
  const { t } = o;
  const thinking = o.pose === 'chin';
  const step = o.walking ? Math.sin(t * 11) : 0;
  for (const side of [-1, 1]) {
    g.save();
    g.translate(side * 4.1 - step * side * 1.35, -Math.max(0, step * side) * 2.25);
    frontPart(g, BOOT, SHELL, 0.95);
    rect(g, -1.9, -1.05, 3.8, 0.7, tint('#626db3'));
    g.restore();
  }

  mitten(g, -7.5, -7 + step * 0.95, -1);
  if (!thinking) mitten(g, 7.5, -7 - step * 0.95, 1);
  frontPart(g, TORSO, SHELL, 1.1);
  round(g, -3.1, -7.5, 6.2, 3.35, 0.9, tint('#6977bf'));
  const chest = tint('#d8e6ff');
  prompt(g, -1.9, -7, 0.61, chest);
  rect(g, -0.15, -5.16, 1.85, 0.58, chest);
  if (thinking) frontPart(g, THINKING_ARM, SHELL, 0.75);

  g.save();
  if (thinking) {
    g.translate(0, -8);
    g.rotate(0.065);
    g.translate(0, 8);
  }
  frontPart(g, HEAD, CLOUD);
  shape(g, CHIN, tint('#8896df'));
  shape(g, CREST, tint('#c2cbfc'));
  round(g, -2, -23.55, 3.7, 0.7, 0.35, tint('#e7eaff'));
  round(g, -10.7, -20.3, 3.2, 0.7, 0.35, tint('#d4dbff'));
  screen(g, o, thinking, top);
  g.restore();

  if (thinking) {
    // A pivot at the wrist keeps the mitten on the cheek through the tap.
    g.save();
    g.translate(12, -11.5);
    g.rotate(Math.sin(t * 5) * 0.11);
    mitten(g, -0.25, -2.1, 1);
    g.restore();
  }
  held(g, o.pose, [9, -4.5], [0, -4], t);
}

// The seated axes of Claude: `a` runs right across the back, `b` up-left toward the desk and `c` up from the seat.
const AXIS = 0.82;
type Quad = [Pt, Pt, Pt, Pt];
const iso = (a: number, b: number, c: number): Pt => [(a - b) * AXIS, (-(a + b) * AXIS) / 2 - c];

// A front outline stood upright across the back at depth `near`, `seatY` above the seat, extruded out to `far`.
function backPart(g: Ctx, pts: Outline, seatY: number, near: number, far: number, color: string): void {
  volume(g, pts, ([x, y]) => iso(x, near, -y - seatY), iso(0, far - near, 0), [-1, -AXIS], color);
}

// An arm from the shoulder at `a` forward to the keys, its hand `reach` across and down on its key when `press` is 1.
function backArm(g: Ctx, a: number, reach: number, press: number): void {
  const near = -4.8;
  const far = 13;
  const shoulder: Quad = [iso(a, near, 3.5), iso(a + 3.7, near, 3.5), iso(a + 3.7, near, 7.5), iso(a, near, 7.5)];
  const tips: Quad = [
    iso(a + reach, far, 6.6 - press),
    iso(a + 3.7 + reach, far, 6.6 - press),
    iso(a + 3.7 + reach, far, 9.6 - press),
    iso(a + reach, far, 9.6 - press),
  ];
  const edge = tint(INK);
  shape(g, [shoulder[0], tips[0], tips[3], shoulder[3]], tint('#7381cc'), edge);
  shape(g, [shoulder[3], tips[3], tips[2], shoulder[2]], tint('#a4b3ef'), edge);
  const cuff: [Pt, Pt] = [iso(a + reach, far - 3, 9.2 - press), iso(a + 3.7 + reach, far - 3, 9.2 - press)];
  shape(g, [cuff[0], tips[3], tips[2], cuff[1]], tint('#d9e3ff'), edge, 0.4);
  shape(g, [...shoulder], tint(SHELL), edge);
}

// Puff at the desk from behind, the middle of its seat at the origin, with a three-slot vent on its head.
function back(g: Ctx, o: Character, top: boolean): void {
  const [far, near] = presses(o.pose, o.t, o.age);
  backArm(g, 5.2, -1.2, far);
  backPart(g, TORSO, 3, -5, 4, SHELL);
  backPart(g, HEAD, 3, -4.25, 3.3, CLOUD);
  backArm(g, -9.5, 0.1, near);

  const [x, y] = iso(0, -4.25, 0);
  g.save();
  g.transform(AXIS, -AXIS / 2, 0, 1, x, y + 3);
  shape(g, BACK_CHIN, tint('#8997e0'));
  shape(g, BACK_CREST, tint('#bcc7f9'));
  round(g, -5.5, -16.8, 11, 5.5, 1.65, tint('#c1c9fb'));
  round(g, -5, -16.5, 10, 4.75, 1.4, tint('#7a87ce'));
  for (let i = 0; i < 3; i++) round(g, -3.55 + i * 1.55, -15.6, 0.82, 2.7, 0.4, tint('#485582'));
  round(g, 2.35, -14.8, 1.55, 1.55, 0.55, top ? '#bdffe9' : tint('#cfdefb'));
  g.restore();
}

// Astra's comet in its soft glow, drifting around (x, y).
function comet(g: Ctx, x: number, y: number, t: number): void {
  const cx = x + Math.sin(t * 1.9) * 0.8;
  const cy = y + Math.sin(t * 2.3) * 0.75;
  glow(g, cx, cy, 15, '#aae8ff', 0.21 + light.night * 0.12);
  g.save();
  g.translate(cx, cy);
  const tail = Math.sin(t * 2.3) * 0.8;
  shape(
    g,
    COMET_TAIL.map(([px, py], i) => [px, i === 2 ? py + tail : py]),
    '#81b8df',
  );
  shape(g, COMET_STAR, '#dbfff4', '#537ea7', 0.55);
  rect(g, 8.4, -4.75 + tail, 1.1, 1.1, '#c2efee');
  g.restore();
}

// Draws Puff with its feet at the origin, or the middle of its seat once it sits.
export function drawCodex(g: Ctx, o: Character): void {
  const { t } = o;
  const top = o.tier.lvl >= 4;
  g.save();
  g.globalAlpha *= o.alpha;
  g.lineJoin = 'round';
  const up = 1 - o.sit;
  g.fillStyle = `rgba(50,25,60,${(top ? 0.16 : 0.24) * up})`;
  g.beginPath();
  g.ellipse(0, 0, top ? 10 : 12.5, 2.8, 0, 0, TAU);
  g.fill();
  const hover = top ? 3 + Math.sin(t * 2.35) * 0.85 : 0;
  const bob = o.walking ? Math.abs(Math.sin(t * 11)) * 0.6 : (1 + Math.sin(t * 2.4)) * 0.28;
  g.translate(0, -(hover + bob) * up);
  if (turnAround(g, o)) {
    back(g, o, top);
    if (top) comet(g, -9, -25, t);
  } else {
    // Puff faces the viewer either way, so its screen never shows mirrored.
    g.scale(o.face, 1);
    g.translate(0, 3 * o.sit);
    front(g, o, top);
    if (top) comet(g, 8, -28.5, t);
  }
  g.restore();
}
