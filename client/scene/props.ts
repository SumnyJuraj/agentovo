import type { Pose } from '../stations.ts';
import { addGlow, star4 } from './glow.ts';
import { type Ctx, rrect } from './iso.ts';
import { TAU } from './math.ts';

// The things the character holds, drawn in its sprite pixels with its feet at the origin.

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

// What the character holds in a pose: in `hand`, its front hand, or a book or a letter up in front of it at `front`.
export function held(g: Ctx, pose: Pose, hand: [number, number], front: [number, number], t: number): void {
  const [x, y] = front;
  if (pose === 'broom') broom(g, hand, t);
  else prop(g, pose, hand, t);
  if (pose === 'book') book(g, x, y);
  if (pose === 'letter') letter(g, x + 2, y + 1);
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
