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
const BOARD = { u: 86, w: 30, z: 40, h: 43 };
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

  // Left wall: striped paper, wainscot, a landscape picture, the clock face and a lamp.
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
  const pu = (N - 6.4) * 16;
  const pw = 32;
  g.fillStyle = T('#a0703c');
  g.fillRect(pu - 2, 64, pw + 4, 30);
  g.fillStyle = T(mix('#9fd3ff', '#ffe2c4', 0.3));
  g.fillRect(pu, 66, pw, 26);
  g.fillStyle = T('#7cc65a');
  g.beginPath();
  g.moveTo(pu, 66);
  g.quadraticCurveTo(pu + 10, 80, pu + 18, 70);
  g.quadraticCurveTo(pu + 26, 78, pu + pw, 68);
  g.lineTo(pu + pw, 66);
  g.fill();
  g.fillStyle = T('#ffcf5a');
  g.beginPath();
  g.arc(pu + 24, 85, 3, 0, TAU);
  g.fill();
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

  const { u: wu, w: ww, z: wz, h: wh } = WINDOW;
  const sg = g.createLinearGradient(0, wz + wh, 0, wz);
  sg.addColorStop(0, sky.colors[0]);
  sg.addColorStop(1, sky.colors[2]);
  g.fillStyle = T('#8a5a35');
  g.fillRect(wu - 4, wz - 4, ww + 8, wh + 8);
  g.fillStyle = sg;
  g.fillRect(wu, wz, ww, wh);

  g.restore();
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

export type WallState = { todos: Todo[]; portal: number; clock: Date };

// The clock hands, the view out of the window, and the right wall's chalkboard and portal, which overlap the window's curtain.
export function drawWallsLive(g: Ctx, t: number, sky: Sky, s: WallState): void {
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
  const d = s.clock;
  hand((((d.getHours() % 12) + d.getMinutes() / 60) / 12) * TAU, 4.5, 1.4);
  hand((d.getMinutes() / 60) * TAU, 6.5, 1);
  g.strokeStyle = '#e0435a';
  hand((d.getSeconds() / 60) * TAU, 6.5, 0.5);
  g.lineCap = 'butt';
  g.restore();

  g.save();
  planeY(g, 0, 0);
  const { u: wu, w: ww, z: wz, h: wh } = WINDOW;
  g.save();
  g.beginPath();
  g.rect(wu, wz, ww, wh);
  g.clip();
  if (sky.night > 0.3) {
    const hoursAfterDusk = (sky.hour + 24 - 18) % 24;
    const moonU = wu - 8 + (hoursAfterDusk / 12) * (ww + 16);
    const moonZ = wz + 18 + Math.sin((hoursAfterDusk / 12) * Math.PI) * 18;
    g.fillStyle = '#fff6dc';
    g.beginPath();
    g.arc(moonU, moonZ, 5, 0, TAU);
    g.fill();
    g.fillStyle = sky.colors[0];
    g.beginPath();
    g.arc(moonU + 2.5, moonZ + 1.5, 4.3, 0, TAU);
    g.fill();
    for (let k = 0; k < 7; k++) {
      g.fillStyle = `rgba(255,255,230,${sky.night * (0.5 + 0.5 * Math.sin(t * 2 + k))})`;
      g.fillRect(wu + ((k * 13) % ww), wz + 8 + ((k * 17) % 38), 1.2, 1.2);
    }
  } else {
    g.fillStyle = 'rgba(255,255,255,.85)';
    const cx = wu + ((t * 3) % (ww + 20)) - 10;
    for (const [dx, dz, rr] of [
      [0, 30, 5],
      [5, 32, 6],
      [10, 30, 4.5],
    ] as const) {
      g.beginPath();
      g.arc(cx + dx, wz + dz, rr, 0, TAU);
      g.fill();
    }
  }
  g.restore();
  g.fillStyle = T('#8a5a35');
  g.fillRect(wu + ww / 2 - 1, wz, 2, wh);
  g.fillRect(wu, wz + wh / 2 - 1, ww, 2);
  g.fillStyle = T('#f29fb8');
  g.beginPath();
  g.moveTo(wu - 6, wz + wh + 6);
  g.quadraticCurveTo(wu + 4, wz + 30, wu - 2, wz - 2);
  g.lineTo(wu - 8, wz - 2);
  g.fill();
  g.beginPath();
  g.moveTo(wu + ww + 6, wz + wh + 6);
  g.quadraticCurveTo(wu + ww - 4, wz + 30, wu + ww + 2, wz - 2);
  g.lineTo(wu + ww + 8, wz - 2);
  g.fill();
  g.fillStyle = T('#a0703c');
  g.fillRect(wu - 8, wz - 6, ww + 16, 3);

  const { u: bu, w: bw, z: bz, h: bh } = BOARD;
  g.fillStyle = T('#9c6b45');
  g.fillRect(bu - 3, bz - 3, bw + 6, bh + 6);
  g.fillStyle = T('#2f5249');
  g.fillRect(bu, bz, bw, bh);
  ptext(g, 'TASKS', bu + bw / 2, bz + bh - 8, `700 5.5px ${SANS}`, CHALK, 'center');
  drawTodos(g, s.todos);
  g.fillStyle = T('#8a5a35');
  g.fillRect(bu - 4, bz - 6, bw + 8, 3);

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
  g.fillStyle = portalGradient(g, s.portal);
  g.fillRect(pc - 12, 0, 24, 70);
  g.strokeStyle = `rgba(230,210,255,${0.35 + 0.5 * s.portal})`;
  g.lineWidth = 1.2;
  const sp = t * (0.8 + s.portal * 3);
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
  g.restore();
}
