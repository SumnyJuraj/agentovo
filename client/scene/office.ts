import type { Layers, Room } from '../rooms.ts';
import { stationFor } from '../stations.ts';
import { isAsleep } from '../words.ts';
import { bubbleFor, drawBubble } from './bubble.ts';
import { CHAR_SCALE, type Character, charTop, drawClaude } from './claude.ts';
import { light } from './color.ts';
import { DOVE_END, drawDove } from './dove.ts';
import { furniture } from './furniture.ts';
import { glow } from './glow.ts';
import { drawHelperMarks, helperItems } from './helpers.ts';
import { drawIsland, drawIslandEdge, drawIslandGlow, drawRoots, LANTERNS } from './island.ts';
import { type Ctx, P } from './iso.ts';
import { clamp } from './math.ts';
import { drawParticles, emit, emitters, type Particle } from './particles.ts';
import { drawFloor, drawRuneCircle, drawWalls, drawWallsLive } from './room.ts';
import type { Sky } from './sky.ts';

// One frame's clock. `t` and `dt` in seconds, `now` in client ms, `wall` is Date.now() for wire times.
// `cacheSky` is the sky rounded to the step at which cached layers are redrawn; `cacheKey` names that step.
export type Frame = {
  t: number;
  dt: number;
  now: number;
  wall: number;
  clock: Date;
  sky: Sky;
  cacheSky: Sky;
  cacheKey: string;
};

// The rock, the walls and the island's edges in room pixels: the area of the cached layers and of a click.
export const AREA = { x: -200, y: -140, w: 400, h: 510 };

// The parts of a room that do not move: behind the characters, and the island's edge in front of them.
function drawBack(g: Ctx, r: Room, sky: Sky): void {
  drawIsland(g, r.decor.rock, sky.night);
  drawFloor(g, r.decor.pal);
  drawWalls(g, r.decor.pal, sky);
}

function drawFront(g: Ctx, r: Room, sky: Sky): void {
  drawIslandEdge(g, r.decor, sky.night);
}

// Layers are cached at scales in steps of 2^(1/4), so a gliding camera rebuilds them only a few times.
const cacheScale = (px: number): number => 2 ** (Math.ceil(Math.log2(px) * 4) / 4);

// A zoomed room is drawn live: its cached layers would take tens of megabytes.
const CACHE_MAX_PX = 4;

function layer(px: number, draw: (g: OffscreenCanvasRenderingContext2D) => void): OffscreenCanvas {
  const c = new OffscreenCanvas(Math.ceil(AREA.w * px), Math.ceil(AREA.h * px));
  const g = c.getContext('2d');
  if (!g) throw new Error('2d context unavailable');
  g.setTransform(px, 0, 0, px, -AREA.x * px, -AREA.y * px);
  draw(g);
  return c;
}

// The static layers of a room at one light step and pixel scale; built on a miss, two kept per room.
function layers(r: Room, f: Frame, px: number): Layers {
  const key = `${f.cacheKey}@${px}`;
  const hit = r.layers.get(key);
  if (hit) return hit;
  const sky = f.cacheSky;
  const live = light.night;
  light.night = sky.night;
  const built = {
    back: layer(px, (g) => drawBack(g, r, sky)),
    front: layer(px, (g) => drawFront(g, r, sky)),
  };
  light.night = live;
  r.layers.set(key, built);
  const oldest = r.layers.keys().next().value;
  if (r.layers.size > 2 && oldest !== undefined) r.layers.delete(oldest);
  return built;
}

function blit(g: Ctx, c: OffscreenCanvas, px: number): void {
  g.drawImage(c, AREA.x, AREA.y, c.width / px, c.height / px);
}

// Draws one office in room coordinates. `px` is device pixels per room pixel.
export function drawOffice(g: Ctx, r: Room, f: Frame, px: number): void {
  const { t, dt, now, wall } = f;
  const o = r.office;
  const a = r.act;
  const { night } = f.sky;
  const cachePx = cacheScale(px);
  const built = cachePx <= CACHE_MAX_PX ? layers(r, f, cachePx) : null;
  const portal = a.kind === 'magic' ? 1 : 0.1;

  drawIslandGlow(g, night);
  drawRoots(g, r.decor.rock, t);
  if (built) blit(g, built.back, cachePx);
  else drawBack(g, r, f.sky);
  drawRuneCircle(g, t, clamp((a.kind === 'summon' ? 1 : 0) + (o.helpers.length > 0 ? 0.7 : 0), 0, 1));
  drawWallsLive(g, t, f.sky, { todos: o.todos, portal, clock: f.clock });

  const items = furniture({ g, t, act: a, decor: r.decor, emit: (p: Particle) => emit(r.fx, p) });
  const st = stationFor(a);
  const sitZ = !r.walking && !st.wander && st.sit ? st.sit : 0;
  const [cx, cy] = P(r.x, r.y, sitZ);
  const k = r.tier;
  const cs = CHAR_SCALE * k.size;
  const asleep = isAsleep(a.kind, o.activity.since, wall);
  const ch: Character = {
    t: t + r.decor.phase,
    tier: k,
    seed: r.decor.phase,
    pose: r.walking ? 'walk' : a.kind === 'thinking' && now < r.letterUntil ? 'letter' : st.pose,
    face: r.face,
    walking: r.walking,
    sit: sitZ > 0,
    glasses: !r.walking && st.glasses === true,
    sleep: asleep,
    alpha: a.kind === 'leave' ? clamp(1 - (now - r.actAt - 2500) / 2500, 0, 1) : 1,
  };
  items.push([
    r.x + r.y + 0.05,
    () => {
      g.save();
      g.translate(cx, cy);
      g.scale(cs, cs);
      drawClaude(g, ch);
      g.restore();
    },
  ]);
  items.push(...helperItems(g, r, f));
  items.sort((p, q) => p[0] - q[0]);
  for (const [, draw] of items) draw();
  if (built) blit(g, built.front, cachePx);
  else drawFront(g, r, f.sky);

  // Lights.
  g.globalCompositeOperation = 'lighter';
  const lamp = 0.18 + 0.5 * night;
  const [lx, ly] = P(8.7, 5.35, 30);
  glow(g, lx, ly, 70, '#ffc874', lamp * (a.kind === 'idle' ? 1 : 0.6));
  const [sx, sy] = P(0, 1.6, 86);
  glow(g, sx, sy, 45, '#ffd890', lamp * 0.7);
  const [mx, my] = P(0.4, 5.3, 64);
  glow(g, mx, my, 40, '#7fc8ff', a.kind === 'coding' ? 0.45 : 0.12);
  const [qx, qy] = P(9.1, 0, 40);
  glow(g, qx, qy, 50, '#b48cff', 0.15 + portal * 0.4);
  for (const [x, y] of LANTERNS) {
    const [gx, gy] = P(x, y, 29);
    glow(g, gx, gy, 22, '#ffd36b', 0.1 + 0.3 * night);
  }
  g.globalCompositeOperation = 'source-over';

  const headY = cy - (charTop(k) + (k.lvl >= 4 && !ch.sit ? 7 : 0) + 4) * cs;
  emitters(r.fx, { act: a, walking: r.walking, face: r.face, asleep, tier: k.lvl }, dt, cx, cy - 13 * cs);
  drawParticles(g, r.fx, dt);
  drawHelperMarks(g, r, f);
  const bubble = bubbleFor(a, o.errorAt, wall);
  if (bubble && (!r.walking || a.kind === 'asking')) drawBubble(g, bubble, cx, headY, t);
  if (r.dove !== null) {
    const s = (now - r.dove) / 1000;
    if (s >= DOVE_END) r.dove = null;
    else drawDove(g, s, [cx + 12 * cs * r.face, cy - 30 * cs], t);
  }
}
