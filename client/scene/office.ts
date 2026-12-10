import type { Layers, Room } from '../rooms.ts';
import { stationFor } from '../stations.ts';
import { bubbleFor, drawBubble, drawBug, ERROR_MS } from './bubble.ts';
import { CHAR_SCALE, type Character, charTop, drawClaude } from './claude.ts';
import { light } from './color.ts';
import { DOVE_END, drawDove } from './dove.ts';
import { drawFlyer, FLYER_END } from './flyer.ts';
import { furniture } from './furniture.ts';
import { glow } from './glow.ts';
import { drawHelperMarks, helperItems } from './helpers.ts';
import { drawIsland, drawIslandEdge, drawIslandGlow, LANTERNS } from './island.ts';
import { type Ctx, N, P, path, WH } from './iso.ts';
import { clamp } from './math.ts';
import { drawParticles, emitters } from './particles.ts';
import { drawFloor, drawRuneCircle, drawWalls, drawWallsLive } from './room.ts';
import type { Sky } from './sky.ts';
import { drawUndersideLive } from './underside.ts';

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
  drawUndersideLive(g, r.decor.rock, t, night);
  if (built) blit(g, built.back, cachePx);
  else drawBack(g, r, f.sky);
  drawRuneCircle(g, t, clamp((a.kind === 'summon' ? 1 : 0) + (o.helpers.length > 0 ? 0.7 : 0), 0, 1));
  drawWallsLive(g, t, f.sky, { todos: o.todos, portal, clock: f.clock });

  const st = stationFor(a);
  const asleep = st.bed === true;
  const items = furniture({
    g,
    t,
    act: a,
    detail: o.activity.detail,
    age: (now - r.actAt) / 1000,
    failed: wall - o.errorAt < ERROR_MS,
    asleep,
    decor: r.decor,
  });
  const atStation = !r.walking && !st.wander;
  const inBed = atStation && asleep;
  const sitZ = atStation && st.sit ? st.sit : 0;
  // In bed the character lies under the duvet, up to its eyes.
  const [cx, cy] = inBed ? P(8.62, 8.95, 17) : P(r.x, r.y, sitZ);
  const k = r.tier;
  const cs = CHAR_SCALE * k.size;
  const [sw, sh] = inBed ? [CHAR_SCALE * 0.95, CHAR_SCALE * 0.8] : [cs, cs];
  const ch: Character = {
    t: t + r.decor.phase,
    tier: k,
    seed: r.decor.phase,
    pose: r.walking ? 'walk' : a.kind === 'thinking' && now < r.letterUntil ? 'letter' : st.pose,
    face: inBed ? 1 : r.face,
    walking: r.walking,
    sit: sitZ > 0 || inBed,
    glasses: !r.walking && st.glasses === true,
    sleep: inBed,
    alpha: a.kind === 'leave' ? clamp(1 - (now - r.actAt - 2500) / 2500, 0, 1) : 1,
    age: (now - r.actAt) / 1000,
    back: atStation && st.back === true,
  };
  items.push([
    r.x + r.y + 0.05,
    () => {
      g.save();
      g.translate(cx, cy);
      g.scale(sw, sh);
      drawClaude(g, ch);
      g.restore();
    },
  ]);
  items.push(...helperItems(g, r, f));
  items.sort((p, q) => p[0] - q[0]);
  for (const [, draw] of items) draw();
  if (built) blit(g, built.front, cachePx);
  else drawFront(g, r, f.sky);

  // The lights go out while the character sleeps.
  r.dark += ((inBed ? 1 : 0) - r.dark) * Math.min(1, dt * 1.4);
  if (r.dark > 0.01) {
    path(g, [P(-0.4, -0.4, WH + 6), P(N, -0.4, WH + 6), P(N, -0.4), P(N, N), P(-0.4, N), P(-0.4, N, WH + 6)]);
    g.fillStyle = `rgba(12,10,46,${0.6 * r.dark})`;
    g.fill();
  }

  // Lights.
  g.globalCompositeOperation = 'lighter';
  const lit = 1 - 0.9 * r.dark;
  const lamp = (0.18 + 0.5 * night) * lit;
  const [lx, ly] = P(8.7, 5.35, 30);
  glow(g, lx, ly, 70, '#ffc874', lamp * (a.kind === 'idle' && a.variant === 'lounge' ? 1 : 0.6));
  const [sx, sy] = P(0, 1.6, 86);
  glow(g, sx, sy, 45, '#ffd890', lamp * 0.7);
  const [mx, my] = P(0.4, 5.3, 64);
  const screen = a.kind === 'terminal' ? '#5dff9a' : '#7fc8ff';
  glow(g, mx, my, 40, screen, (a.kind === 'coding' || a.kind === 'terminal' ? 0.45 : 0.12) * lit);
  const [fx, fy] = P(0.72, 8.45, 38);
  glow(g, fx, fy, 30, '#7fd8ff', (0.06 + 0.2 * night) * lit);
  if (r.dark > 0.01) {
    const [wx, wy] = P(3.7, 0, 70);
    glow(g, wx, wy, 46, '#9fb4ff', 0.3 * r.dark);
    const [bx, by] = P(8.6, 8.4, 24);
    glow(g, bx, by, 40, '#8fa0ff', 0.14 * r.dark);
  }
  const [qx, qy] = P(9.1, 0, 40);
  glow(g, qx, qy, 50, '#b48cff', 0.15 + portal * 0.4);
  for (const [x, y] of LANTERNS) {
    const [gx, gy] = P(x, y, 29);
    glow(g, gx, gy, 22, '#ffd36b', 0.1 + 0.3 * night);
  }
  g.globalCompositeOperation = 'source-over';

  const headX = inBed ? cx + 14 : cx;
  const headY = inBed ? cy - charTop(k) * sh - 2 : cy - (charTop(k) + (k.lvl >= 4 && !ch.sit ? 7 : 0) + 4) * cs;
  const lift = inBed ? 13 * sh : 13 * cs;
  emitters(r.fx, { act: a, walking: r.walking, face: r.face, asleep: inBed, tier: k.lvl }, dt, headX, cy - lift);
  drawParticles(g, r.fx, dt);
  drawHelperMarks(g, r, f);
  if (wall - o.errorAt < ERROR_MS) drawBug(g, ...P(r.x, r.y), (wall - o.errorAt) / 1000, t);
  const bubble = bubbleFor(a, o.errorAt, wall);
  if (bubble && (!r.walking || a.kind === 'asking')) drawBubble(g, bubble, headX, headY, t);
  if (r.flyer !== null) {
    const s = (now - r.flyer.at) / 1000;
    if (s >= FLYER_END) r.flyer = null;
    else if (s >= 0) drawFlyer(g, r.flyer.kind, s);
  }
  if (r.dove !== null) {
    const s = (now - r.dove) / 1000;
    if (s >= DOVE_END) r.dove = null;
    else drawDove(g, s, [cx + 12 * cs * r.face, cy - 30 * cs], t);
  }
}
