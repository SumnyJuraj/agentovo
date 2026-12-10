import type { Activity } from '../../shared/village.ts';
import { CHAIR } from '../stations.ts';
import { dk, lt, T } from './color.ts';
import type { Decor } from './decor.ts';
import { box, type Ctx, MONO, P, planeX, planeY, ptext } from './iso.ts';
import { lerp, TAU } from './math.ts';

// A drawing step with its depth (x + y of its front corner); the scene sorts these together with the character.
export type Item = [number, () => void];

// `detail` and `age` (seconds) are the activity's detail and time since it began, `failed` tells that its tool
// just failed, `asleep` that the character sleeps in the bed with the screens off.
export type Scene = {
  g: Ctx;
  t: number;
  act: Pick<Activity, 'kind' | 'variant'>;
  detail: string;
  age: number;
  failed: boolean;
  asleep: boolean;
  decor: Decor;
};

function bookshelf({ g, t, act, decor }: Scene): void {
  box(g, 0, 0.5, 0, 0.85, 2.4, 100, '#9c6b45');
  g.save();
  planeX(g, 0.85, 2.9);
  g.fillStyle = T('#6e4529');
  g.fillRect(1.5, 3, 35.4, 94);
  g.fillStyle = T('#b07c50');
  for (const z of [3, 26, 49, 72, 95]) g.fillRect(0, z, 38.4, 3);
  // The book in the character's hands is missing from the shelf.
  const holds = (act.kind === 'reading' && act.variant !== 'image') || act.kind === 'searching';
  const taken = holds ? Math.floor(t * 0.7) % decor.books.length : -1;
  for (const [i, b] of decor.books.entries()) {
    if (i === taken) continue;
    const z0 = 6 + b.shelf * 23;
    g.fillStyle = T(b.c);
    if (b.lean) {
      g.save();
      g.translate(b.u, z0);
      g.rotate(-0.25);
      g.fillRect(0, 0, b.w, b.h);
      g.restore();
    } else g.fillRect(b.u, z0, b.w, b.h);
    g.fillStyle = 'rgba(255,255,255,.35)';
    g.fillRect(b.u + 0.5, z0 + b.h - 4, b.w - 1, 1);
  }
  g.restore();
  const [px, py] = P(0.42, 1.2, 100);
  g.fillStyle = T('#d9825b');
  g.fillRect(px - 4, py - 7, 8, 7);
  g.fillStyle = T('#6cbf4f');
  for (let k = 0; k < 5; k++) {
    g.beginPath();
    g.ellipse(
      px + (k - 2) * 3.2,
      py - 9 + Math.abs(k - 2) * 1.5 + Math.sin(t + k) * 0.6,
      2.2,
      5,
      (k - 2) * 0.4,
      0,
      TAU,
    );
    g.fill();
  }
  g.strokeStyle = T('#5aa642');
  g.lineWidth = 1.3;
  g.beginPath();
  g.moveTo(px + 3, py - 3);
  g.quadraticCurveTo(px + 9, py + 10, px + 6, py + 24 + Math.sin(t) * 2);
  g.stroke();
}

function pottedPlant({ g, t }: Scene): void {
  box(g, 0.25, 6.85, 0, 0.55, 0.55, 15, '#d9825b');
  const [px, py] = P(0.52, 7.12, 15);
  g.fillStyle = T('#4fae5a');
  for (let k = 0; k < 7; k++) {
    const a = -Math.PI / 2 + (k - 3) * 0.38 + Math.sin(t * 0.9 + k) * 0.05;
    g.beginPath();
    g.ellipse(px + Math.cos(a) * 10, py + Math.sin(a) * 14, 3.2, 9, a + Math.PI / 2, 0, TAU);
    g.fill();
  }
}

function desk(scene: Scene): void {
  const { g, t, act, asleep, decor } = scene;
  for (const [x, y] of [
    [0.1, 4.1],
    [1.2, 4.1],
    [0.1, 6.35],
    [1.2, 6.35],
  ] as const) {
    box(g, x, y, 0, 0.15, 0.15, 34, '#8a5a35');
  }
  box(g, 0.05, 5.5, 16, 1.2, 0.85, 18, '#b07c50');
  box(g, 0, 4.0, 34, 1.5, 2.65, 5, '#c48a58');
  box(g, 0.3, 5.15, 39, 0.15, 0.3, 7, '#6d6275');
  box(g, 0.13, 4.3, 46, 0.2, 2.0, 37, '#4a4057');
  g.save();
  planeX(g, 0.33, 6.3);
  g.fillStyle = '#18203a';
  g.fillRect(2, 49, 28, 31);
  g.save();
  g.beginPath();
  g.rect(2, 49, 28, 31);
  g.clip();
  if (asleep) {
    g.fillStyle = '#05070d';
    g.fillRect(2, 49, 28, 31);
  } else if (act.kind === 'terminal') {
    g.translate(2, 49);
    g.scale(1.1, 1.1);
    g.translate(-2, -42);
    terminalScreen(scene);
  } else if (act.kind === 'coding' && act.variant === 'docs') {
    const off = (t * 6) % 4.5;
    g.fillStyle = 'rgba(230,230,240,.85)';
    for (let i = 0; i < 9; i++) g.fillRect(4, 77 - i * 4.5 + off - 4.5, i % 4 === 3 ? 10 : 22 - ((i * 7) % 6), 1.4);
  } else if (act.kind === 'coding') {
    const off = (t * 14) % 4.5;
    for (let i = 0; i < 9; i++) {
      const line = decor.codeLines[(i + Math.floor((t * 14) / 4.5)) % decor.codeLines.length];
      if (!line) continue;
      const [w, ind, c] = line;
      g.fillStyle = c;
      g.fillRect(4 + ind, 77 - i * 4.5 + off - 4.5, w, 1.8);
    }
  } else {
    g.fillStyle = 'rgba(140,200,255,.6)';
    g.fillRect(4, 74, 10, 1.6);
    g.fillRect(4, 70, 16, 1.6);
    if (Math.floor(t * 2) % 2) g.fillRect(4, 65, 2.5, 2.5);
  }
  g.restore();
  g.restore();
  box(g, 1.08, 4.6, 39, 0.36, 1.6, 2, '#efe8f6');
  box(g, 0.6, 6.15, 39, 0.22, 0.22, 7, '#f48fb1');
  if (act.kind === 'coding') {
    const [mx, my] = P(0.65, 6.25, 48);
    g.strokeStyle = 'rgba(255,255,255,.5)';
    g.lineWidth = 0.8;
    for (let k = 0; k < 2; k++) {
      g.beginPath();
      g.moveTo(mx + k * 3, my);
      g.quadraticCurveTo(mx + k * 3 + Math.sin(t * 3 + k) * 3, my - 5, mx + k * 3, my - 10);
      g.stroke();
    }
  }
}

// The desk chair in two parts, so a character on it sorts between the seat and the low back.
function chairSeat({ g, decor }: Scene): void {
  const { x, y, z } = CHAIR;
  box(g, x - 0.5, y - 0.07, 0, 1.0, 0.14, 3, '#6d6275');
  box(g, x - 0.07, y - 0.5, 0, 0.14, 1.0, 3, '#6d6275');
  box(g, x - 0.1, y - 0.1, 3, 0.2, 0.2, z - 8, '#6d6275');
  box(g, x - 0.45, y - 0.85, z - 5, 0.9, 1.7, 5, decor.pal.chair);
}

function chairBack({ g, decor }: Scene): void {
  const { x, y, z } = CHAIR;
  box(g, x + 0.4, y - 0.8, z, 0.14, 1.6, 8, decor.pal.chair);
}

const GREEN = '#7dffa8';
const DIM = 'rgba(125,255,168,.45)';
const SPINNER = '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏';
const TEST_NAMES = ['cart', 'api', 'auth', 'utils', 'db'];
const GIT_GRAPH = ['* main', '|\\', '| * feat', '|/'];
const PUSH_LOG = ['* main', '|  ↑ origin', '|  push ok ✓'];
const LOADING: Record<string, string> = { install: 'fetching…', build: 'compiling…', deploy: 'uploading…' };

// A terminal on the computer screen (u 2-22, v 42-70, v up): the command and a sketch of its output.
function terminalScreen({ g, t, act, detail, age, failed }: Scene): void {
  g.fillStyle = '#0a140f';
  g.fillRect(2, 42, 20.5, 28);
  g.save();
  g.beginPath();
  g.rect(2, 42, 20.5, 28);
  g.clip();
  const font = `500 3.3px ${MONO}`;
  const line = (i: number, text: string, color = DIM) => ptext(g, text, 3.2, 61 - i * 4.3, font, color);
  ptext(g, `$ ${detail.slice(0, 13)}`, 3.2, 66, font, GREEN);
  const shown = (rate: number, count: number) => Math.min(count, Math.floor(age * rate));
  switch (act.variant) {
    case 'test':
      for (const [i, name] of TEST_NAMES.slice(0, shown(2.2, 5)).entries()) {
        const bad = failed && i === shown(2.2, 5) - 1;
        line(i, `${bad ? '✗' : '✓'} ${name}`, bad ? '#ff6b7a' : GREEN);
      }
      break;
    case 'git':
    case 'push': {
      const log = act.variant === 'push' ? PUSH_LOG : GIT_GRAPH;
      for (const [i, text] of log.slice(0, shown(2.5, log.length)).entries()) line(i, text, i ? DIM : GREEN);
      break;
    }
    case 'install':
    case 'build':
    case 'deploy': {
      const k = Math.min(1, (age * 0.35) % 1.15);
      line(0, LOADING[act.variant] ?? '');
      g.strokeStyle = GREEN;
      g.lineWidth = 0.5;
      g.strokeRect(3.2, 50, 17, 3);
      g.fillStyle = GREEN;
      g.fillRect(3.6, 50.4, 16.2 * k, 2.2);
      ptext(g, `${Math.round(k * 100)}%`, 3.2, 45.5, font, GREEN);
      break;
    }
    case 'db':
      g.strokeStyle = DIM;
      g.lineWidth = 0.4;
      g.beginPath();
      for (let i = 0; i < 4; i++) {
        g.moveTo(3, 61 - i * 4);
        g.lineTo(21, 61 - i * 4);
      }
      for (const u of [3, 9, 15, 21]) {
        g.moveTo(u, 61);
        g.lineTo(u, 49);
      }
      g.stroke();
      line(3, '(3 rows)', GREEN);
      break;
    case 'lint':
      line(0, 'checking…');
      if (age > 1) line(1, '0 problems', GREEN);
      break;
    case 'watch':
      line(0, `${SPINNER[Math.floor(t * 10) % SPINNER.length]} running…`, GREEN);
      line(1, `elapsed ${Math.floor(age)}s`);
      break;
    case 'stop':
      line(0, '^C', GREEN);
      break;
    default: {
      const off = (t * 9) % 4.3;
      g.fillStyle = DIM;
      for (let i = 0; i < 5; i++) g.fillRect(3.2, 58 - i * 4.3 + off - 4.3, 4 + ((i * 7) % 13), 1.5);
    }
  }
  if (Math.floor(t * 2.5) % 2) {
    g.fillStyle = GREEN;
    g.fillRect(19.4, 43.5, 1.8, 2.6);
  }
  g.restore();
}

const FISH = ['#ff9a4a', '#ffd36b', '#ff7aa8'];

// An aquarium on a low cabinet by the left wall; fish swim to and fro behind the glass.
function aquarium({ g, t }: Scene): void {
  box(g, 0.05, 7.6, 0, 0.75, 1.75, 24, '#9c6b45');
  box(g, 0.1, 7.7, 24, 0.62, 1.55, 26, { top: '#d8f2ff', py: '#6cc0e6', px: '#5ab4e0' });
  g.save();
  planeX(g, 0.72, 9.25);
  g.fillStyle = T('#e8cf9a');
  g.fillRect(0, 24, 24.8, 3);
  g.strokeStyle = T('#3f9a4a');
  g.lineWidth = 1.2;
  for (const u of [4, 7, 18, 21]) {
    g.beginPath();
    g.moveTo(u, 26);
    g.quadraticCurveTo(u + Math.sin(t * 1.5 + u) * 2, 33, u + Math.sin(t * 1.2 + u) * 1.5, 39 + (u % 3) * 2);
    g.stroke();
  }
  for (const [i, color] of FISH.entries()) {
    const p = (t * (0.08 + i * 0.03) + i * 0.6) % 2;
    const dir = p < 1 ? 1 : -1;
    const u = 4 + (p < 1 ? p : 2 - p) * 17;
    const v = 32 + i * 5 + Math.sin(t * 2 + i) * 1.2;
    g.fillStyle = T(color);
    g.beginPath();
    g.ellipse(u, v, 2.6, 1.5, 0, 0, TAU);
    g.fill();
    g.beginPath();
    g.moveTo(u - dir * 2, v);
    g.lineTo(u - dir * 4.5, v + 1.6);
    g.lineTo(u - dir * 4.5, v - 1.6);
    g.fill();
  }
  g.fillStyle = 'rgba(255,255,255,.7)';
  for (let i = 0; i < 3; i++) {
    const k = (t * 0.5 + i / 3) % 1;
    g.beginPath();
    g.arc(20 + Math.sin(t * 3 + i) * 0.8, 27 + k * 22, 0.7, 0, TAU);
    g.fill();
  }
  g.fillStyle = 'rgba(255,255,255,.25)';
  g.fillRect(1, 27, 1.2, 22);
  g.restore();
  box(g, 0.08, 7.68, 50, 0.66, 1.59, 1.5, '#6d6275');
}

function crates({ g }: Scene): void {
  box(g, 1.6, 9.0, 0, 0.75, 0.75, 22, '#d4a373');
  box(g, 2.45, 9.2, 0, 0.6, 0.6, 16, '#c49060');
  box(g, 1.7, 9.1, 22, 0.55, 0.55, 14, '#e0b383');
}

function globe({ g, t, act }: Scene): void {
  box(g, 2.25, 0.75, 0, 0.35, 0.35, 28, '#8a5a35');
  const [gx, gy] = P(2.42, 0.92, 40);
  g.save();
  g.beginPath();
  g.arc(gx, gy, 8, 0, TAU);
  g.fillStyle = T('#7ec8e3');
  g.fill();
  g.clip();
  const rot = t * (act.kind === 'web' ? 1.2 : 0.15);
  g.fillStyle = T('#8fd16b');
  for (let k = 0; k < 4; k++) {
    const x = gx - 12 + ((rot * 8 + k * 7) % 24);
    g.beginPath();
    g.ellipse(x, gy - 3 + k * 2.2, 3.5, 2.2, k, 0, TAU);
    g.fill();
  }
  g.restore();
  g.strokeStyle = T('#c8962e');
  g.lineWidth = 1.3;
  g.beginPath();
  g.arc(gx, gy, 9.5, -1.9, 1.3);
  g.stroke();
}

function telescope({ g }: Scene): void {
  const top = P(3.95, 1.1, 40);
  g.strokeStyle = T('#8a5a35');
  g.lineWidth = 1.6;
  for (const [fx, fy] of [P(3.65, 1.35), P(4.25, 1.3), P(3.95, 0.75)]) {
    g.beginPath();
    g.moveTo(top[0], top[1]);
    g.lineTo(fx, fy);
    g.stroke();
  }
  const a = P(3.6, 1.55, 46);
  const b = P(4.35, 0.6, 72);
  g.strokeStyle = T('#d4a24c');
  g.lineWidth = 5;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(a[0], a[1]);
  g.lineTo(b[0], b[1]);
  g.stroke();
  g.strokeStyle = T('#a87a2c');
  g.lineWidth = 6.5;
  g.beginPath();
  g.moveTo(lerp(a[0], b[0], 0.55), lerp(a[1], b[1], 0.55));
  g.lineTo(lerp(a[0], b[0], 0.6), lerp(a[1], b[1], 0.6));
  g.stroke();
  g.fillStyle = T('#fff2c2');
  g.beginPath();
  g.arc(b[0], b[1], 2.8, 0, TAU);
  g.fill();
  g.lineCap = 'butt';
}

function sideTable({ g }: Scene): void {
  box(g, 8.45, 5.1, 0, 0.5, 0.5, 22, '#9c6b45');
  const [lx, ly] = P(8.7, 5.35, 22);
  g.strokeStyle = T('#6d6275');
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(lx, ly);
  g.lineTo(lx, ly - 18);
  g.stroke();
  g.fillStyle = T('#ffd6a0');
  g.beginPath();
  g.moveTo(lx - 7, ly - 16);
  g.lineTo(lx + 7, ly - 16);
  g.lineTo(lx + 4, ly - 26);
  g.lineTo(lx - 4, ly - 26);
  g.fill();
}

// An easel with a picture, where the character looks at images and PDFs.
function easel({ g }: Scene): void {
  const top = P(9.3, 3.7, 50);
  g.strokeStyle = T('#8a5a35');
  g.lineWidth = 1.6;
  for (const [fx, fy] of [P(8.95, 3.85), P(9.7, 3.85), P(9.3, 3.35)]) {
    g.beginPath();
    g.moveTo(top[0], top[1]);
    g.lineTo(fx, fy);
    g.stroke();
  }
  g.save();
  planeY(g, 3.75, 8.85);
  g.fillStyle = T('#a0703c');
  g.fillRect(-1, 16, 17, 2.5);
  g.fillStyle = T('#fffaf0');
  g.fillRect(0, 19, 15, 22);
  g.fillStyle = T('#9fd3ff');
  g.fillRect(1.2, 30, 12.6, 9.8);
  g.fillStyle = T('#ffd1a1');
  g.fillRect(1.2, 26, 12.6, 4);
  g.fillStyle = T('#7cc65a');
  g.beginPath();
  g.moveTo(1.2, 26);
  g.quadraticCurveTo(5, 33, 8, 29);
  g.quadraticCurveTo(11, 33, 13.8, 28);
  g.lineTo(13.8, 26);
  g.fill();
  g.fillStyle = T('#ff9a4a');
  g.beginPath();
  g.arc(10, 36, 2, 0, TAU);
  g.fill();
  g.fillStyle = 'rgba(60,40,60,.5)';
  g.fillRect(1.2, 21, 8, 1);
  g.fillRect(1.2, 23, 11, 1);
  g.restore();
}

// The bed in three parts, so a character lying in it sorts between the mattress and the duvet.
function bedFrame({ g }: Scene): void {
  box(g, 7.75, 7.42, 0, 1.75, 0.16, 36, '#8a5a35');
  box(g, 7.75, 7.58, 0, 1.75, 2.1, 13, '#a87a50');
  box(g, 7.83, 7.63, 13, 1.6, 1.98, 6, '#fff6ea');
  box(g, 7.98, 7.7, 19, 1.3, 0.5, 4, '#ffffff');
}

function duvet({ g, decor }: Scene): void {
  const { rug, rug2 } = decor.pal;
  box(g, 7.8, 8.45, 19, 1.66, 1.2, 3.5, { top: lt(rug, 0.15), py: rug2, px: dk(rug2, 0.1) });
  const [ax, ay] = P(7.8, 8.85, 22.5);
  const [bx, by] = P(9.46, 8.85, 22.5);
  g.strokeStyle = T(lt(rug, 0.5));
  g.lineWidth = 1.2;
  g.beginPath();
  g.moveTo(ax, ay);
  g.lineTo(bx, by);
  g.stroke();
}

// The cat sleeps on the floor and wakes up when the agent waits for the person.
function cat({ g, t, act }: Scene): void {
  const [cx, cy] = P(3.9, 7.4);
  const alert = act.kind === 'asking';
  g.fillStyle = 'rgba(50,25,60,.18)';
  g.beginPath();
  g.ellipse(cx, cy, 11, 4, 0, 0, TAU);
  g.fill();
  g.fillStyle = T('#f0a35e');
  g.strokeStyle = T('#f0a35e');
  g.lineWidth = 3;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(cx + 8, cy - 2);
  g.quadraticCurveTo(cx + 15, cy - 4 + Math.sin(t * 1.6) * 3, cx + 12, cy - 9 + Math.sin(t * 1.6) * 2);
  g.stroke();
  g.beginPath();
  g.ellipse(cx, cy - 4, 10, 6, 0, 0, TAU);
  g.fill();
  const hy = alert ? cy - 12 : cy - 6;
  g.beginPath();
  g.arc(cx - 8, hy, 5, 0, TAU);
  g.fill();
  g.beginPath();
  g.moveTo(cx - 12, hy - 2);
  g.lineTo(cx - 11, hy - 8);
  g.lineTo(cx - 8, hy - 4);
  g.moveTo(cx - 7, hy - 4);
  g.lineTo(cx - 4, hy - 8);
  g.lineTo(cx - 4, hy - 2);
  g.fill();
  g.fillStyle = T('#d9874a');
  g.fillRect(cx - 2, cy - 9, 2, 5);
  g.fillRect(cx + 3, cy - 9, 2, 5);
  g.strokeStyle = '#3a2440';
  g.lineWidth = 0.8;
  if (alert) {
    g.fillStyle = '#3a2440';
    g.fillRect(cx - 11, hy - 1, 1.2, 1.6);
    g.fillRect(cx - 7, hy - 1, 1.2, 1.6);
  } else {
    g.beginPath();
    g.arc(cx - 10, hy, 1, 0.2, Math.PI - 0.2);
    g.moveTo(cx - 5, hy);
    g.arc(cx - 6, hy, 1, 0.2, Math.PI - 0.2);
    g.stroke();
  }
  g.lineCap = 'butt';
}

function armchairBack({ g, decor }: Scene): void {
  const { arm } = decor.pal;
  box(g, 7.05, 6.0, 16, 1.15, 0.28, 32, arm);
  box(g, 7.0, 6.1, 16, 0.22, 1.15, 12, arm);
}

function armchairBase({ g, decor }: Scene): void {
  const { arm } = decor.pal;
  box(g, 7.05, 6.1, 0, 1.15, 1.15, 16, dk(arm, 0.1));
  box(g, 7.2, 6.3, 16, 0.85, 0.95, 4, lt(arm, 0.2));
}

function armchairFront({ g, decor }: Scene): void {
  box(g, 8.0, 6.1, 16, 0.22, 1.15, 12, decor.pal.arm);
}

function bedFoot({ g }: Scene): void {
  box(g, 7.75, 9.66, 0, 1.75, 0.14, 21, '#8a5a35');
}

type Piece = readonly [depth: number, draw: (s: Scene) => void, show?: (s: Scene) => boolean];

const PIECES: Piece[] = [
  [2.1, bookshelf],
  [2.9, globe],
  [4.6, telescope],
  [6.0, desk],
  [CHAIR.x + CHAIR.y, chairSeat],
  [CHAIR.x + CHAIR.y + 0.1, chairBack],
  [7.3, pottedPlant],
  [9.1, aquarium],
  [11.3, cat],
  [11.6, crates, (s) => s.act.kind === 'terminal' && s.act.variant === 'install'],
  [13.2, easel],
  [13.6, sideTable],
  [13.7, armchairBack],
  [13.9, armchairBase],
  [14.8, armchairFront],
  [16.4, bedFrame],
  [18.0, duvet],
  [18.6, bedFoot],
];
PIECES.sort((a, b) => a[0] - b[0]);

// Draws furniture and depth-sorted actors in one merge pass, placing furniture before actors at equal depth.
export function drawFurniture(s: Scene, actors: Item[]): void {
  if (actors.length > 1) actors.sort((a, b) => a[0] - b[0]);
  let ai = 0;
  for (const [depth, draw, show] of PIECES) {
    while (ai < actors.length) {
      const actor = actors[ai];
      if (!actor || actor[0] >= depth) break;
      actor[1]();
      ai++;
    }
    if (!show || show(s)) draw(s);
  }
  while (ai < actors.length) {
    actors[ai]?.[1]();
    ai++;
  }
}
