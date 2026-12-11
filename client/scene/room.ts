import type { Todo } from '../../shared/village.ts';
import { dk, lt, mix, rgba, T } from './color.ts';
import type { Palette } from './decor.ts';
import { box, type Ctx, N, P, planeF, planeX, planeY, poly, ptext, SANS, WH } from './iso.ts';
import { TAU } from './math.ts';
import type { Sky } from './sky.ts';

// Center of the rug and its rune circle, where helpers appear and vanish.
export const RUG: [number, number] = [5, 5.4];

// Wall positions in pixels along the wall plane.
const WINDOW = { u: 40, w: 38, z: 46, h: 50 };
const BOARD = { u: 90, w: 29, z: 42, h: 43 };
const PORTAL = { c: 146, z: 52 };
const CLOCK = { u: (N - 3.5) * 16, z: 92 };

// Floor boards and the round rug; static.
export function drawFloor(g: Ctx, pal: Palette): void {
  poly(g, [P(0, 0), P(N, 0), P(N, N), P(0, N)], T('#e3b583'), T('#b98653'), 1.2);
  g.save();
  planeF(g);
  g.strokeStyle = rgba(T('#a8723f'), 0.45);
  g.lineWidth = 0.035;
  for (let y = 0.62; y < N; y += 0.62) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(N, y);
    g.stroke();
  }
  for (let i = 0; i < 16; i++) {
    const y = i * 0.62;
    const x = ((i * 3.7) % 9) + 0.5;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x, y + 0.62);
    g.stroke();
  }
  const [cx, cy] = RUG;
  g.fillStyle = T(pal.rug);
  g.beginPath();
  g.arc(cx, cy, 2.3, 0, TAU);
  g.fill();
  g.strokeStyle = T(lt(pal.rug, 0.4));
  g.lineWidth = 0.1;
  g.beginPath();
  g.arc(cx, cy, 2.0, 0, TAU);
  g.stroke();
  g.strokeStyle = T(pal.rug2);
  g.lineWidth = 0.14;
  g.beginPath();
  g.arc(cx, cy, 1.45, 0, TAU);
  g.stroke();
  g.fillStyle = T(lt(pal.rug, 0.3));
  g.beginPath();
  g.arc(cx, cy, 0.5, 0, TAU);
  g.fill();
  g.strokeStyle = T(lt(pal.rug, 0.35));
  g.lineWidth = 0.05;
  for (let a = 0; a < TAU; a += TAU / 36) {
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * 2.3, cy + Math.sin(a) * 2.3);
    g.lineTo(cx + Math.cos(a) * 2.48, cy + Math.sin(a) * 2.48);
    g.stroke();
  }
  g.restore();
}

// The rune circle on the rug; glows while helpers live.
export function drawRuneCircle(g: Ctx, t: number, level: number): void {
  if (level <= 0.02) return;
  const [cx, cy] = RUG;
  g.save();
  planeF(g);
  g.globalCompositeOperation = 'lighter';
  g.strokeStyle = `rgba(200,170,255,${0.75 * level})`;
  g.lineWidth = 0.07;
  g.beginPath();
  g.arc(cx, cy, 1.75, 0, TAU);
  g.stroke();
  g.beginPath();
  g.arc(cx, cy, 1.2, 0, TAU);
  g.stroke();
  for (let k = 0; k < 12; k++) {
    const a = (k * TAU) / 12 + t * 0.5;
    const x = cx + Math.cos(a) * 1.48;
    const y = cy + Math.sin(a) * 1.48;
    g.beginPath();
    g.moveTo(x - 0.1, y - 0.1);
    g.lineTo(x + 0.1, y + 0.1);
    g.moveTo(x + 0.1, y - 0.1);
    g.lineTo(x, y + 0.12);
    g.stroke();
  }
  for (const rot of [-t * 0.3, -t * 0.3 + Math.PI]) {
    g.beginPath();
    for (let k = 0; k < 3; k++) {
      const a = rot + (k * TAU) / 3;
      g.lineTo(cx + Math.cos(a) * 1.2, cy + Math.sin(a) * 1.2);
    }
    g.closePath();
    g.stroke();
  }
  g.restore();
}

function portalArch(g: Ctx, rad: number, w: number): void {
  const { c, z } = PORTAL;
  g.beginPath();
  g.moveTo(c - w, 2);
  g.lineTo(c - w, z);
  g.arc(c, z, rad, Math.PI, 0, true);
  g.lineTo(c + w, 2);
  g.closePath();
}

// Walls and the wall parts that neither move nor lie under a moving part; static.
export function drawWalls(g: Ctx, pal: Palette, sky: Sky): void {
  const { wallL, wallR, trim } = pal;
  box(g, -0.4, -0.4, 0, N + 0.4, 0.4, WH, { top: lt(trim, 0.3), py: wallR, px: trim });
  box(g, -0.4, 0, 0, 0.4, N, WH, { top: lt(trim, 0.3), py: trim, px: wallL });

  // Left wall: striped paper, wainscot, clock face and lamp.
  g.save();
  planeX(g, 0, N);
  g.fillStyle = rgba(T(lt(wallL, 0.5)), 0.6);
  for (let u = 6; u < N * 16; u += 16) g.fillRect(u, 30, 6, WH - 34);
  g.fillStyle = T(dk(wallL, 0.12));
  g.fillRect(0, 0, N * 16, 30);
  g.fillStyle = T(dk(wallL, 0.25));
  g.fillRect(0, 28, N * 16, 3);
  g.fillRect(0, 0, N * 16, 4);
  g.strokeStyle = rgba(T(dk(wallL, 0.3)), 0.4);
  g.lineWidth = 0.8;
  for (let u = 10; u < N * 16; u += 20) g.strokeRect(u, 7, 14, 17);
  g.fillStyle = T('#8a5a35');
  g.beginPath();
  g.arc(CLOCK.u, CLOCK.z, 10, 0, TAU);
  g.fill();
  g.fillStyle = T('#fff8ea');
  g.beginPath();
  g.arc(CLOCK.u, CLOCK.z, 8, 0, TAU);
  g.fill();
  const lu = (N - 1.6) * 16;
  g.fillStyle = T('#c8962e');
  g.fillRect(lu, 74, 3, 8);
  g.fillStyle = T('#fff0c0');
  g.beginPath();
  g.moveTo(lu - 4, 92);
  g.lineTo(lu + 7, 92);
  g.lineTo(lu + 5, 82);
  g.lineTo(lu - 2, 82);
  g.fill();
  g.restore();

  // Right wall: dots, wainscot, the window frame with the sky.
  g.save();
  planeY(g, 0, 0);
  g.fillStyle = rgba(T(lt(wallR, 0.5)), 0.7);
  for (let u = 8; u < N * 16; u += 13) {
    for (let z = 40; z < WH - 6; z += 13) {
      g.beginPath();
      g.arc(u + ((z / 13) % 2) * 6, z, 1.6, 0, TAU);
      g.fill();
    }
  }
  g.fillStyle = T(dk(wallR, 0.12));
  g.fillRect(0, 0, N * 16, 30);
  g.fillStyle = T(dk(wallR, 0.25));
  g.fillRect(0, 28, N * 16, 3);
  g.fillRect(0, 0, N * 16, 4);

  drawWindow(g, sky);
  g.restore();
}

function drawWindow(g: Ctx, sky: Sky): void {
  const { u: wu, w: ww, z: wz, h: wh } = WINDOW;
  const sg = g.createLinearGradient(0, wz + wh, 0, wz);
  sg.addColorStop(0, sky.colors[0]);
  sg.addColorStop(0.55, sky.colors[1]);
  sg.addColorStop(1, sky.colors[2]);
  g.fillStyle = T('#8a5a35');
  g.fillRect(wu - 4, wz - 4, ww + 8, wh + 8);
  g.fillStyle = sg;
  g.fillRect(wu, wz, ww, wh);
  g.save();
  g.beginPath();
  g.rect(wu, wz, ww, wh);
  g.clip();
  g.fillStyle = `rgba(255,250,235,${0.65 * sky.night})`;
  for (let k = 0; k < 9; k++) {
    g.beginPath();
    g.arc(wu + 3 + ((k * 19) % 31), wz + 5 + ((k * 13) % 41), 0.3 + (k % 3) * 0.14, 0, TAU);
    g.fill();
  }
  g.restore();
  g.fillStyle = T('#8a5a35');
  g.fillRect(wu + ww / 2 - 1, wz, 2, wh);
  g.fillRect(wu, wz + wh / 2 - 1, ww, 2);
  g.fillStyle = T('#a0703c');
  g.fillRect(wu - 5, wz - 5, ww + 10, 2);
}

const CHALK = 'rgba(245,242,230,.92)';
const portalGradients = new Map<number, CanvasGradient>();

function portalGradient(g: Ctx, level: number): CanvasGradient {
  const hit = portalGradients.get(level);
  if (hit) return hit;
  const { c, z } = PORTAL;
  const grad = g.createRadialGradient(c, z - 12, 2, c, z - 12, 40);
  grad.addColorStop(0, mix('#f3d9ff', '#ffffff', level * 0.5));
  grad.addColorStop(0.4, '#a170ff');
  grad.addColorStop(1, '#2d1a6b');
  portalGradients.set(level, grad);
  return grad;
}

function drawTodos(g: Ctx, todos: Todo[]): void {
  const { u: bu, w: bw, z: bz } = BOARD;
  if (todos.length === 0) {
    g.strokeStyle = CHALK;
    g.lineWidth = 0.7;
    g.beginPath();
    g.arc(bu + bw / 2, bz + 19, 3, 0, TAU);
    g.stroke();
    return;
  }
  const done = todos.filter((x) => x.status === 'completed').length;
  for (const [i, td] of todos.slice(0, 6).entries()) {
    const z = bz + BOARD.h - 14 - i * 5.2;
    const mark = td.status === 'completed' ? '✓' : td.status === 'in_progress' ? '▸' : '○';
    const col =
      td.status === 'in_progress'
        ? 'rgba(255,230,120,.95)'
        : td.status === 'completed'
          ? 'rgba(180,240,190,.85)'
          : CHALK;
    ptext(g, mark, bu + 2, z, `600 4.2px ${SANS}`, col);
    ptext(g, td.text.slice(0, 10), bu + 7, z, `500 3.8px ${SANS}`, col);
    if (td.status === 'completed') {
      g.strokeStyle = 'rgba(180,240,190,.6)';
      g.lineWidth = 0.4;
      g.beginPath();
      g.moveTo(bu + 7, z + 1.5);
      g.lineTo(bu + 7 + Math.min(20, td.text.length * 1.8), z + 1.5);
      g.stroke();
    }
  }
  g.fillStyle = 'rgba(255,255,255,.18)';
  g.fillRect(bu + 3, bz + 3, bw - 6, 2.4);
  g.fillStyle = 'rgba(160,240,170,.9)';
  g.fillRect(bu + 3, bz + 3, ((bw - 6) * done) / todos.length, 2.4);
}

type WallState = { todos: Todo[]; portal: number; clock: Date };

function drawClockHands(g: Ctx, d: Date): void {
  g.save();
  planeX(g, 0, N);
  const { u: cu, z: cz } = CLOCK;
  g.strokeStyle = '#3a2440';
  g.lineCap = 'round';
  const hand = (ang: number, len: number, w: number) => {
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(cu, cz);
    g.lineTo(cu + Math.sin(ang) * len, cz + Math.cos(ang) * len);
    g.stroke();
  };
  hand((((d.getHours() % 12) + d.getMinutes() / 60) / 12) * TAU, 4.5, 1.4);
  hand((d.getMinutes() / 60) * TAU, 6.5, 1);
  g.strokeStyle = '#e0435a';
  hand((d.getSeconds() / 60) * TAU, 6.5, 0.5);
  g.lineCap = 'butt';
  g.restore();
}

function drawChalkboard(g: Ctx, todos: Todo[]): void {
  const { u: bu, w: bw, z: bz, h: bh } = BOARD;
  g.fillStyle = T('#9c6b45');
  g.fillRect(bu - 3, bz - 3, bw + 6, bh + 6);
  g.fillStyle = T('#2f5249');
  g.fillRect(bu, bz, bw, bh);
  ptext(g, 'TASKS', bu + bw / 2, bz + bh - 8, `700 5.5px ${SANS}`, CHALK, 'center');
  drawTodos(g, todos);
  g.fillStyle = T('#8a5a35');
  g.fillRect(bu - 4, bz - 6, bw + 8, 3);
}

function drawPortal(g: Ctx, t: number, portal: number): void {
  const { c: pc, z: pz } = PORTAL;
  portalArch(g, 16, 16);
  g.fillStyle = T('#8d8aa6');
  g.fill();
  g.strokeStyle = rgba(T('#5c5975'), 0.7);
  g.lineWidth = 0.8;
  for (let k = 0; k < 7; k++) {
    const a = (Math.PI * k) / 6;
    g.beginPath();
    g.moveTo(pc + Math.cos(a) * 11, pz + Math.sin(a) * 11);
    g.lineTo(pc + Math.cos(a) * 16, pz + Math.sin(a) * 16);
    g.stroke();
  }
  for (const z of [12, 26, 40]) {
    g.beginPath();
    g.moveTo(pc - 16, z);
    g.lineTo(pc - 11, z);
    g.moveTo(pc + 11, z);
    g.lineTo(pc + 16, z);
    g.stroke();
  }
  g.save();
  portalArch(g, 11, 11);
  g.clip();
  g.fillStyle = portalGradient(g, portal);
  g.fillRect(pc - 12, 0, 24, 70);
  g.strokeStyle = `rgba(230,210,255,${0.35 + 0.5 * portal})`;
  g.lineWidth = 1.2;
  const sp = t * (0.8 + portal * 3);
  for (let k = 0; k < 4; k++) {
    g.beginPath();
    for (let i = 0; i < 25; i++) {
      const f = i * 0.04;
      const a = sp + (k * TAU) / 4 + f * 7;
      g.lineTo(pc + Math.cos(a) * f * 14, pz - 12 + Math.sin(a) * f * 14 * 1.2);
    }
    g.stroke();
  }
  g.restore();
}

export function drawWallsLive(g: Ctx, t: number, { clock, todos, portal }: WallState): void {
  drawClockHands(g, clock);
  g.save();
  planeY(g, 0, 0);
  drawChalkboard(g, todos);
  drawPortal(g, t, portal);
  g.restore();
}
