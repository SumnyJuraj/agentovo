import { context2d } from '../dom.ts';
import type { Quality } from '../quality.ts';
import { isAsleep, type Layers, type Room } from '../rooms.ts';
import { CHAIR, stationFor } from '../stations.ts';
import type { PerfMs, WallMs } from '../time.ts';
import { bubbleFor, drawBubble, drawBug, ERROR_MS } from './bubble.ts';
import { characterTop, drawCharacter } from './character.ts';
import { CHAR_SCALE, type Character } from './claude.ts';
import { light } from './color.ts';
import { drawDove } from './dove.ts';
import { drawFlyer } from './flyer.ts';
import { drawFurniture, type Item } from './furniture.ts';
import { glow, setEssentialGlowsOnly, withLighter } from './glow.ts';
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
  quality: Quality;
  t: number;
  dt: number;
  now: PerfMs;
  wall: WallMs;
  clock: Date;
  sky: Sky;
  cacheSky: Sky;
  cacheKey: string;
  gliding: boolean;
};

// The rock, the walls and the island's edges in room pixels: the area of the cached layers and of a click.
export const AREA = { x: -200, y: -140, w: 400, h: 510 };

// The parts of a room that do not move: behind the characters, and the island's edge in front of them.
function drawBack(g: Ctx, r: Room, sky: Sky): void {
  drawIsland(g, r.decor.rock, sky.night);
  drawFloor(g, r.decor.pal);
  drawWalls(g, r.decor.pal, sky);
}

// Layers are cached at scales in steps of 2^(1/4) to cap cache entries across sizes.
const cacheScale = (px: number): number => 2 ** (Math.ceil(Math.log2(px) * 4) / 4);

// A zoomed room is drawn live: its cached layers would take tens of megabytes.
const CACHE_MAX_PX = 4;

function layer(px: number, quality: Quality, draw: (g: OffscreenCanvasRenderingContext2D) => void): OffscreenCanvas {
  const c = new OffscreenCanvas(Math.ceil(AREA.w * px), Math.ceil(AREA.h * px));
  const g = context2d(c.getContext('2d'));
  setEssentialGlowsOnly(g, quality === 'low');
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
  let built: Layers;
  try {
    built = {
      back: layer(scale, f.quality, (g) => drawBack(g, r, sky)),
      front: layer(scale, f.quality, (g) => drawIslandEdge(g, r.decor, sky.night)),
      px: scale,
    };
  } finally {
    light.night = live;
  }
  r.layers.set(key, built);
  const oldest = r.layers.keys().next().value;
  if (r.layers.size > 2 && oldest !== undefined) r.layers.delete(oldest);
  return built;
}

function blit(g: Ctx, c: OffscreenCanvas, px: number): void {
  g.drawImage(c, AREA.x, AREA.y, c.width / px, c.height / px);
}

// Room glows and spark particles in one `'lighter'` batch.
function drawAdditive(g: Ctx, r: Room, f: Frame, portal: number): void {
  const a = r.act;
  const { night } = f.sky;
  const activeMonitor = a.kind === 'coding' || a.kind === 'terminal';
  const activePortal = a.kind === 'magic';
  const essentialOnly = f.quality === 'low';
  if (essentialOnly && !activeMonitor && !activePortal) return;
  const lit = 1 - 0.9 * r.dark;
  withLighter(g, () => {
    if (!essentialOnly || activeMonitor) {
      const [mx, my] = P(0.4, 5.3, 64);
      const screen = a.kind === 'terminal' ? '#5dff9a' : '#7fc8ff';
      glow(g, mx, my, 40, screen, (activeMonitor ? 0.45 : 0.12) * lit, activeMonitor);
    }
    if (!essentialOnly || activePortal) {
      const [qx, qy] = P(9.1, 0, 40);
      glow(g, qx, qy, 50, '#b48cff', 0.15 + portal * 0.4, activePortal);
    }
    if (essentialOnly) return;
    const lamp = (0.18 + 0.5 * night) * lit;
    const [sx, sy] = P(0, 1.6, 86);
    glow(g, sx, sy, 45, '#ffd890', lamp * 0.7);
    const [fx, fy] = P(0.72, 8.45, 38);
    glow(g, fx, fy, 30, '#7fd8ff', (0.06 + 0.2 * night) * lit);
    if (r.dark > 0.01) {
      const [wx, wy] = P(3.7, 0, 70);
      glow(g, wx, wy, 46, '#9fb4ff', 0.3 * r.dark);
      const [bx, by] = P(8.6, 8.4, 24);
      glow(g, bx, by, 40, '#8fa0ff', 0.14 * r.dark);
    }
    for (const [x, y] of LANTERNS) {
      const [gx, gy] = P(x, y, 29);
      glow(g, gx, gy, 22, '#ffd36b', 0.1 + 0.3 * night);
    }
    drawSparks(g, r.fx);
    drawHelperSparks(g, r);
  });
}

function drawDimming(g: Ctx, dark: number): void {
  if (dark > 0.01) {
    path(g, [P(-0.4, -0.4, WH + 6), P(N, -0.4, WH + 6), P(N, -0.4), P(N, N), P(-0.4, N), P(-0.4, N, WH + 6)]);
    g.fillStyle = `rgba(12,10,46,${0.6 * dark})`;
    g.fill();
  }
}

export function stepOfficeParticles(r: Room, f: Frame): void {
  const pos = stance(r, r.tier);
  const [x, y] = pos.at;
  const a = r.act;
  const k = r.tier;
  const cs = CHAR_SCALE * k.size * pos.size;
  const resting = !r.walking && isAsleep(a);
  emitters(
    r.fx,
    { act: a, walking: r.walking, face: r.face, asleep: resting, tier: k.lvl },
    f.dt,
    x,
    y - 13 * cs,
    f.quality,
  );
  stepParticles(r.fx, f.dt, f.quality);
  stepHelperParticles(r, f);
}

// Draws one office in room coordinates. `px` is device pixels per room pixel.
export function drawOffice(g: Ctx, r: Room, f: Frame, px: number): void {
  const { t, now, wall } = f;
  const o = r.office;
  const a = r.act;
  const { night } = f.sky;
  const built = layers(r, f, px);
  const portal = a.kind === 'magic' ? 1 : 0.1;

  if (f.quality === 'high') drawIslandGlow(g, night);
  drawUndersideLive(g, r.decor.rock, t, night);
  if (built) blit(g, built.back, built.px);
  else drawBack(g, r, f.sky);
  if (f.quality !== 'low') {
    drawRuneCircle(g, t, clamp((a.kind === 'summon' ? 1 : 0) + (o.helpers.length > 0 ? 0.7 : 0), 0, 1));
  }
  drawWallsLive(g, t, { todos: o.todos, portal, clock: f.clock });

  const st = stationFor(a);
  const asleep = isAsleep(a);
  const resting = !r.walking && asleep;
  const pos = stance(r, r.tier);
  const [cx, cy] = pos.at;
  const k = r.tier;
  const cs = CHAR_SCALE * k.size * pos.size;
  const ch: Character = {
    t: t + r.decor.phase,
    tier: k,
    seed: r.decor.phase,
    pose: r.walking ? 'walk' : a.kind === 'thinking' && now < r.letterUntil ? 'letter' : st.pose,
    face: r.face,
    walking: r.walking,
    sit: resting ? 1 : pos.sit,
    glasses: !r.walking && st.glasses === true,
    sleep: resting,
    alpha: a.kind === 'leave' ? clamp(1 - (now - r.actAt - 2500) / 2500, 0, 1) : 1,
    age: (now - r.actAt) / 1000,
    back: pos.back,
  };
  const actors: Item[] = [[pos.depth, () => drawCharacter(g, o.agent, ch, pos.at, cs)]];
  if (r.helpers.size > 0) actors.push(...helperItems(g, r, f));
  let chairUse = r.seat === CHAIR ? r.seated : 0;
  for (const helper of r.helpers.values()) {
    if (helper.seat === CHAIR) chairUse = Math.max(chairUse, helper.seated);
  }
  drawFurniture(
    {
      g,
      t,
      act: a,
      detail: o.activity.detail,
      age: (now - r.actAt) / 1000,
      failed: o.errorAt !== null && wall - o.errorAt < ERROR_MS,
      asleep,
      decor: r.decor,
      chairUse,
    },
    actors,
  );
  if (built) blit(g, built.front, built.px);
  else drawIslandEdge(g, r.decor, night);

  drawDimming(g, r.dark);

  const headX = cx;
  const headY = cy - (characterTop(o.agent, k) + (k.lvl >= 4 ? 7 * (1 - ch.sit) : 0) + 4) * cs;
  drawAdditive(g, r, f, portal);

  drawParticles(g, r.fx);
  drawHelperMarks(g, r, f);
  if (o.errorAt !== null && wall - o.errorAt < ERROR_MS) drawBug(g, ...P(r.x, r.y), (wall - o.errorAt) / 1000, t);
  const bubble = bubbleFor(a, o.errorAt, wall);
  if (bubble && (!r.walking || a.kind === 'asking')) drawBubble(g, bubble, headX, headY, t);
  if (r.flyer !== null) {
    const s = (now - r.flyer.at) / 1000;
    if (s >= 0) drawFlyer(g, r.flyer.kind, s);
  }
  if (r.dove !== null) {
    const s = (now - r.dove) / 1000;
    drawDove(g, s, [cx + 12 * cs * r.face, cy - 30 * cs], t);
  }
}
