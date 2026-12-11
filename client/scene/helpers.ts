import { HELPER_FADE_MS, type HelperSprite, type Room } from '../rooms.ts';
import { stationFor } from '../stations.ts';
import { bubbleFor, drawBubble } from './bubble.ts';
import { characterTop, drawCharacter } from './character.ts';
import { CHAR_SCALE } from './claude.ts';
import type { Item } from './furniture.ts';
import type { Ctx } from './iso.ts';
import { clamp } from './math.ts';
import type { Frame } from './office.ts';
import { drawParticles, drawSparks, emitters, stepParticles } from './particles.ts';
import { stance } from './stance.ts';

// Bubbles of little Claudes are smaller; a partner session's main agent has full-size bubbles.
const BUBBLE_SCALE = 0.7;

// Rest belongs to the helper's own rug station.
function rests(s: HelperSprite): boolean {
  const st = stationFor(s.helper.activity);
  return (
    !s.walking &&
    s.helper.activity.kind === 'idle' &&
    s.helper.activity.variant !== 'lounge' &&
    s.helper.activity.variant !== 'rest' &&
    s.place.x === st.x &&
    s.place.y === st.y
  );
}

// The helpers as depth-sorted draw calls, to go among the furniture.
export function helperItems(g: Ctx, r: Room, f: Frame): Item[] {
  return [...r.helpers.values()].map((s): Item => {
    const st = stationFor(s.helper.activity);
    const pos = stance(s, s.tier);
    const [x, y] = pos.at;
    const size = CHAR_SCALE * s.tier.size * pos.size;
    const resting = rests(s);
    const draw = () => {
      g.save();
      g.translate(x, y);
      g.scale(size, size);
      drawCharacter(g, s.helper.agent, {
        t: f.t + s.seed,
        tier: s.tier,
        seed: s.seed,
        pose: s.walking ? 'walk' : st.pose,
        face: s.face,
        walking: s.walking,
        sit: resting ? 1 : pos.sit,
        glasses: !s.walking && st.glasses === true,
        sleep: resting,
        alpha: s.gone ? clamp(1 - (f.now - s.gone) / HELPER_FADE_MS, 0, 1) : clamp((f.now - s.born) / 400, 0, 1),
        age: (f.wall - s.helper.activity.since) / 1000,
        back: pos.back,
      });
      g.restore();
    };
    return [pos.depth, draw];
  });
}

// Emits and advances helper particles.
export function stepHelperParticles(r: Room, f: Frame): void {
  for (const s of r.helpers.values()) {
    const pos = stance(s, s.tier);
    const [x, y] = pos.at;
    const size = CHAR_SCALE * s.tier.size * pos.size;
    emitters(
      s.fx,
      { act: s.helper.activity, walking: s.walking, face: s.face, asleep: rests(s), tier: s.tier.lvl },
      f.dt,
      x,
      y - 13 * size,
      f.quality,
    );
    stepParticles(s.fx, f.dt, f.quality);
  }
}

// Draws additive spark particles for all helpers; caller sets the `'lighter'` composite mode.
export function drawHelperSparks(g: Ctx, r: Room): void {
  for (const s of r.helpers.values()) drawSparks(g, s.fx);
}

// What floats above the helpers: their non-additive particles and bubbles.
export function drawHelperMarks(g: Ctx, r: Room, f: Frame): void {
  for (const s of r.helpers.values()) {
    drawParticles(g, s.fx);
    const act = s.helper.activity;
    const bubble = bubbleFor(act, s.helper.errorAt, f.wall);
    if (!bubble || s.leaving || (s.walking && act.kind !== 'asking')) continue;
    const pos = stance(s, s.tier);
    const [x, y] = pos.at;
    const size = CHAR_SCALE * s.tier.size * pos.size;
    g.save();
    g.translate(x, y - (characterTop(s.helper.agent, s.tier) + 4) * size);
    const k = s.partner ? 1 : BUBBLE_SCALE;
    g.scale(k, k);
    drawBubble(g, bubble, 0, 0, f.t);
    g.restore();
  }
}
