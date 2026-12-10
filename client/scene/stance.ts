import type { Walker } from '../rooms.ts';
import type { Tier } from './claude.ts';
import { P, type Pt } from './iso.ts';
import { ease, lerp } from './math.ts';

// Size of the plain look on a seat that faces away from the viewer, against its standing size. The other looks
// come closer to it there, so the largest fits the seat and the smallest reaches the desk.
const BACK_SIZE = 0.66;
// Height of the hop onto a seat and off it, in room pixels.
const HOP = 5;

// How a character holds itself between the floor and its seat. `at` is the point under it on screen in room pixels:
// its feet, or the middle of its seat once it sits. `depth` sorts it among the furniture and `size` is its size
// against standing. `sit` and `back` are for its drawing (see `Character`).
export type Stance = { at: Pt; depth: number; size: number; sit: number; back: boolean };

export function stance(w: Walker, tier: Tier): Stance {
  const { seat } = w;
  if (!seat) return { at: P(w.x, w.y), depth: w.x + w.y + 0.05, size: 1, sit: 0, back: false };
  const k = ease(w.seated);
  const x = lerp(w.x, seat.x, k);
  const y = lerp(w.y, seat.y, k);
  return {
    at: P(x, y, seat.z * k + Math.sin(Math.PI * w.seated) * HOP),
    depth: x + y + 0.05,
    size: seat.back ? lerp(1, BACK_SIZE / Math.sqrt(tier.size), k) : 1,
    sit: w.seated,
    back: seat.back,
  };
}
