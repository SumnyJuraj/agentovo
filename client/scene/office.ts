import type { Layers, Room } from '../rooms.ts';
import { stationFor } from '../stations.ts';
import { bubbleFor, drawBubble, drawBug, ERROR_MS } from './bubble.ts';
import { CHAR_SCALE, type Character, charTop, drawClaude } from './claude.ts';
import { light } from './color.ts';
import { DOVE_END, drawDove } from './dove.ts';
import { drawFlyer, FLYER_END } from './flyer.ts';
import { drawFurniture, type Item } from './furniture.ts';
import { glow, withLighter } from './glow.ts';
import { drawHelperMarks, drawHelperSparks, helperItems, stepHelperParticles } from './helpers.ts';
import { drawIsland, drawIslandEdge, drawIslandGlow, LANTERNS } from './island.ts';
import { type Ctx, N, P, path, WH } from './iso.ts';
import { clamp } from './math.ts';
import { drawParticles, drawSparks, emitters, stepParticles } from './particles.ts';
import { drawFloor, drawRuneCircle, drawWalls, drawWallsLive } from './room.ts';
import type { Sky } from './sky.ts';
import { stance } from './stance.ts';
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
  gliding: boolean;
  light: boolean;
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

// Layers are cached at scales in steps of 2^(1/4) to cap cache entries across sizes.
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

function closestLayer(r: Room, cacheKey: string, px: number): Layers | null {
  let best: Layers | null = null;
  let bestDiff = Number.POSITIVE_INFINITY;
  let bestMatchesSky = false;
  const target = Math.log2(px);
  for (const [key, entry] of r.layers) {
    const matchesSky = key.startsWith(`${cacheKey}@`);
    if (bestMatchesSky && !matchesSky) continue;
    const diff = Math.abs(Math.log2(entry.px) - target);
    if ((matchesSky && !bestMatchesSky) || diff < bestDiff) {
      best = entry;
      bestDiff = diff;
      bestMatchesSky = matchesSky;
    }
  }
  return best;
}

// The static layers of a room at one light step and pixel scale; reuses the nearest cached scale while gliding.
function layers(r: Room, f: Frame, px: number): Layers | null {
  const scale = cacheScale(px);
  const key = `${f.cacheKey}@${scale}`;
  const hit = r.layers.get(key);
  if (hit) return hit;
  if (f.gliding) {
    const reuse = closestLayer(r, f.cacheKey, px);
    if (reuse) return reuse;
  }
  if (scale > CACHE_MAX_PX) return null;
  const sky = f.cacheSky;
  const live = light.night;
  light.night = sky.night;
  const built: Layers = {
    back: layer(scale, (g) => drawBack(g, r, sky)),
    front: layer(scale, (g) => drawFront(g, r, sky)),
    px: scale,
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

// Room glows and spark particles in one `'lighter'` batch; light mode keeps only active highlights.
function drawAdditive(g: Ctx, r: Room, f: Frame, portal: number): void {
  const a = r.act;
  const { night } = f.sky;
  const lit = 1 - 0.9 * r.dark;
  if (f.light) {
    const activeScreen = (a.kind === 'coding' || a.kind === 'terminal') && lit > 0.03;
    const activePortal = a.kind === 'magic';
    if (!activeScreen && !activePortal) return;
    withLighter(g, () => {
      if (activeScreen) {
        const [mx, my] = P(0.4, 5.3, 64);
        glow(g, mx, my, 40, a.kind === 'terminal' ? '#5dff9a' : '#7fc8ff', 0.45 * lit);
      }
      if (activePortal) {
        const [qx, qy] = P(9.1, 0, 40);
        glow(g, qx, qy, 50, '#b48cff', 0.15 + portal * 0.4);
      }
    });
    return;
  }
  withLighter(g, () => {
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
    drawSparks(g, r.fx);
    drawHelperSparks(g, r);
  });
}

// Draws one office in room coordinates. `px` is device pixels per room pixel.
export function drawOffice(g: Ctx, r: Room, f: Frame, px: number): void {
  const { t, dt, now, wall } = f;
  const o = r.office;
  const a = r.act;
  const { night } = f.sky;
  const built = layers(r, f, px);
  const portal = a.kind === 'magic' ? 1 : 0.1;

  if (!f.light) drawIslandGlow(g, night);
  drawUndersideLive(g, r.decor.rock, t, night);
  if (built) blit(g, built.back, built.px);
  else drawBack(g, r, f.sky);
  drawRuneCircle(g, t, clamp((a.kind === 'summon' ? 1 : 0) + (o.helpers.length > 0 ? 0.7 : 0), 0, 1));
  drawWallsLive(g, t, f.sky, { todos: o.todos, portal, clock: f.clock });

  const st = stationFor(a);
  const asleep = st.bed === true;
  const inBed = !r.walking && asleep;
  const pos = stance(r, r.tier);
  // In bed the character lies under the duvet, up to its eyes.
  const [cx, cy] = inBed ? P(8.62, 8.95, 17) : pos.at;
  const k = r.tier;
  const cs = CHAR_SCALE * k.size * pos.size;
  const [sw, sh] = inBed ? [CHAR_SCALE * 0.95, CHAR_SCALE * 0.8] : [cs, cs];
  const ch: Character = {
    t: t + r.decor.phase,
    tier: k,
    seed: r.decor.phase,
    pose: r.walking ? 'walk' : a.kind === 'thinking' && now < r.letterUntil ? 'letter' : st.pose,
    face: inBed ? 1 : r.face,
    walking: r.walking,
    sit: inBed ? 1 : pos.sit,
    glasses: !r.walking && st.glasses === true,
    sleep: inBed,
    alpha: a.kind === 'leave' ? clamp(1 - (now - r.actAt - 2500) / 2500, 0, 1) : 1,
    age: (now - r.actAt) / 1000,
    back: pos.back,
  };
  const actors: Item[] = [
    [
      pos.depth,
      () => {
        g.save();
        g.translate(cx, cy);
        g.scale(sw, sh);
        drawClaude(g, ch);
        g.restore();
      },
    ],
  ];
  if (r.helpers.size > 0) actors.push(...helperItems(g, r, f));
  drawFurniture(
    {
      g,
      t,
      act: a,
      detail: o.activity.detail,
      age: (now - r.actAt) / 1000,
      failed: wall - o.errorAt < ERROR_MS,
      asleep,
      decor: r.decor,
    },
    actors,
  );
  if (built) blit(g, built.front, built.px);
  else drawFront(g, r, f.sky);

  // The lights go out while the character sleeps.
  r.dark += ((inBed ? 1 : 0) - r.dark) * Math.min(1, dt * 1.4);
  if (r.dark > 0.01) {
    path(g, [P(-0.4, -0.4, WH + 6), P(N, -0.4, WH + 6), P(N, -0.4), P(N, N), P(-0.4, N), P(-0.4, N, WH + 6)]);
    g.fillStyle = `rgba(12,10,46,${0.6 * r.dark})`;
    g.fill();
  }

  const headX = inBed ? cx + 14 : cx;
  const headY = inBed ? cy - charTop(k) * sh - 2 : cy - (charTop(k) + (k.lvl >= 4 ? 7 * (1 - ch.sit) : 0) + 4) * cs;
  const lift = inBed ? 13 * sh : 13 * cs;
  const sparks = !f.light;
  emitters(
    r.fx,
    { act: a, walking: r.walking, face: r.face, asleep: inBed, tier: k.lvl, sparks },
    dt,
    headX,
    cy - lift,
  );
  stepParticles(r.fx, dt, sparks);
  stepHelperParticles(r, f);

  drawAdditive(g, r, f, portal);

  drawParticles(g, r.fx);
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
