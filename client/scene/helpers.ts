import { HELPER_FADE_MS, type HelperSprite, type Room } from '../rooms.ts';
import { stationFor } from '../stations.ts';
import { bubbleFor, drawBubble } from './bubble.ts';
import { CHAR_SCALE, charTop, drawClaude } from './claude.ts';
import type { Item } from './furniture.ts';
import { type Ctx, P } from './iso.ts';
import { clamp } from './math.ts';
import type { Frame } from './office.ts';
import { drawParticles, emitters } from './particles.ts';

// Bubbles of little Claudes are smaller; a partner session's main agent has full-size bubbles.
const BUBBLE_SCALE = 0.7;

// A helper at the bed's own spot lies in the bed.
function inBed(s: HelperSprite): boolean {
  const st = stationFor(s.helper.activity);
  return !s.walking && st.bed === true && s.place.x === st.x && s.place.y === st.y;
}

// Feet of a helper on screen, lifted by its seat when it sits at its spot, under the duvet when it lies in bed.
function feet(s: HelperSprite): [number, number] {
  if (inBed(s)) return P(8.62, 8.95, 17);
  return P(s.x, s.y, s.walking ? 0 : s.place.sit);
}

// The helpers as depth-sorted draw calls, to go among the furniture.
export function helperItems(g: Ctx, r: Room, f: Frame): Item[] {
  return [...r.helpers.values()].map((s): Item => {
    const st = stationFor(s.helper.activity);
    const [x, y] = feet(s);
    const size = CHAR_SCALE * s.tier.size;
    const bed = inBed(s);
    const draw = () => {
      g.save();
      g.translate(x, y);
      g.scale(bed ? size * 0.95 : size, bed ? size * 0.8 : size);
      drawClaude(g, {
        t: f.t + s.seed,
        tier: s.tier,
        seed: s.seed,
        pose: s.walking ? 'walk' : st.pose,
        face: bed ? 1 : s.face,
        walking: s.walking,
        sit: bed || (!s.walking && s.place.sit > 0),
        glasses: !s.walking && st.glasses === true,
        sleep: bed,
        alpha: s.gone ? clamp(1 - (f.now - s.gone) / HELPER_FADE_MS, 0, 1) : clamp((f.now - s.born) / 400, 0, 1),
        age: (f.wall - s.helper.activity.since) / 1000,
        back: !s.walking && s.place.sit > 0 && st.back === true,
      });
      g.restore();
    };
    return [s.x + s.y + 0.05, draw];
  });
}

// What floats above the helpers: their particles and bubbles.
export function drawHelperMarks(g: Ctx, r: Room, f: Frame): void {
  for (const s of r.helpers.values()) {
    const [x, y] = feet(s);
    const size = CHAR_SCALE * s.tier.size;
    const act = s.helper.activity;
    emitters(
      s.fx,
      { act, walking: s.walking, face: s.face, asleep: inBed(s), tier: s.tier.lvl },
      f.dt,
      x,
      y - 13 * size,
    );
    drawParticles(g, s.fx, f.dt);
    const bubble = bubbleFor(act, s.helper.errorAt, f.wall);
    if (!bubble || s.leaving || (s.walking && act.kind !== 'asking')) continue;
    g.save();
    g.translate(x, y - (charTop(s.tier) + 4) * size);
    const k = s.partner ? 1 : BUBBLE_SCALE;
    g.scale(k, k);
    drawBubble(g, bubble, 0, 0, f.t);
    g.restore();
  }
}
