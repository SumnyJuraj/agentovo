import { HELPER_FADE_MS, type HelperSprite, isAsleep, type Room } from '../rooms.ts';
import { stationFor } from '../stations.ts';
import { bubbleFor, drawBubble, drawBug, ERROR_MS } from './bubble.ts';
import { characterTop, drawCharacter } from './character.ts';
import { CHAR_SCALE } from './claude.ts';
import type { Item } from './furniture.ts';
import { type Ctx, P } from './iso.ts';
import { clamp } from './math.ts';
import type { Frame } from './office.ts';
import { drawParticles, drawSparks, emitters, stepParticles } from './particles.ts';
import { stance } from './stance.ts';

// Helpers use smaller bubbles than session agents.
const BUBBLE_SCALE = 0.7;

function rests(s: HelperSprite): boolean {
  return !s.walking && !s.leaving && isAsleep(s.helper.activity);
}

// The helpers as depth-sorted draw calls, to go among the furniture.
export function helperItems(g: Ctx, r: Room, f: Frame): Item[] {
  return [...r.helpers].map(([key, s]): Item => {
    const st = stationFor(s.helper.activity);
    const hasLetter = r.letter?.recipient === key && f.now < r.letter.until;
    const pos = stance(s, s.tier);
    const size = CHAR_SCALE * s.tier.size * pos.size;
    const resting = rests(s);
    const draw = () =>
      drawCharacter(
        g,
        s.helper.agent,
        {
          t: f.t + s.seed,
          tier: s.tier,
          seed: s.seed,
          pose: s.walking ? 'walk' : s.helper.activity.kind === 'thinking' && hasLetter ? 'letter' : st.pose,
          face: s.face,
          walking: s.walking,
          sit: resting ? 1 : pos.sit,
          glasses: !s.walking && st.glasses === true,
          sleep: resting,
          alpha:
            s.gone !== null ? clamp(1 - (f.now - s.gone) / HELPER_FADE_MS, 0, 1) : clamp((f.now - s.born) / 400, 0, 1),
          age: (f.wall - s.helper.activity.since) / 1000,
          back: pos.back,
        },
        pos.at,
        size,
      );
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

export function drawHelperMarks(g: Ctx, r: Room, f: Frame): void {
  for (const s of r.helpers.values()) {
    drawParticles(g, s.fx);
    if (s.leaving) continue;
    const { errorAt } = s.helper;
    if (errorAt !== null && f.wall - errorAt < ERROR_MS) drawBug(g, ...P(s.x, s.y), (f.wall - errorAt) / 1000, f.t);
    const act = s.helper.activity;
    const bubble = bubbleFor(act, s.helper.errorAt, f.wall);
    if (!bubble || (s.walking && act.kind !== 'asking')) continue;
    const pos = stance(s, s.tier);
    const [x, y] = pos.at;
    const size = CHAR_SCALE * s.tier.size * pos.size;
    g.save();
    const sit = rests(s) ? 1 : pos.sit;
    g.translate(x, y - (characterTop(s.helper.agent, s.tier, sit) + 4) * size);
    const k = s.partner ? 1 : BUBBLE_SCALE;
    g.scale(k, k);
    drawBubble(g, bubble, 0, 0, f.t);
    g.restore();
  }
}
