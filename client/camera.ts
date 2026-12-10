import { type Box, ROOM, type Spot } from './layout.ts';
import { clamp, lerp } from './scene/math.ts';

// Maps the village to the screen: screen = world * z + (x, y). `zoomed` is 0 over the village and 1 inside a room.
export type View = { z: number; x: number; y: number; zoomed: number };

export const OVERVIEW: View = { z: 1, x: 0, y: 0, zoomed: 0 };

const MOVE_MS = 850;
const FILL = 0.94;

const easeInOut = (k: number): number => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);

// The middle of an island's room in village coordinates.
const roomCenter = (p: Spot): [number, number] => [p.x, p.y + ROOM.cy * p.s];

// The view in which the room of the island at `p` fills `area` (screen pixels).
function roomView(p: Spot, area: Box): View {
  const z = (FILL * Math.min(area.w / ROOM.w, area.h / ROOM.h)) / p.s;
  const [cx, cy] = roomCenter(p);
  return { z, x: area.x + area.w / 2 - cx * z, y: area.y + area.h / 2 - cy * z, zoomed: 1 };
}

// One glide of the camera from a view to the village or into a room. The room's middle travels in a straight line
// on screen while the scale changes at an even rate, so the room stays in sight the whole way.
export type Camera = { from: View; fromKey: string | null; key: string | null; start: number };

export function createCamera(): Camera {
  return { from: OVERVIEW, fromKey: null, key: null, start: 0 };
}

// Starts a glide to the room of `key`, or out to the village for null, from wherever the camera is.
export function aim(cam: Camera, key: string | null, current: View, now: number): void {
  if (key === cam.key) return;
  cam.from = current;
  cam.fromKey = cam.key;
  cam.key = key;
  cam.start = now;
}

// Progress of the glide, eased: 0 at its start, 1 at its end.
export const progress = (cam: Camera, now: number): number => easeInOut(clamp((now - cam.start) / MOVE_MS, 0, 1));

// The view this frame. `spotOf` gives the live spot of an island; `area` is the screen part a room may fill.
export function viewAt(cam: Camera, now: number, spotOf: (key: string) => Spot | undefined, area: Box): View {
  const target = cam.key ? spotOf(cam.key) : undefined;
  const to = target ? roomView(target, area) : OVERVIEW;
  const anchorSpot = target ?? (cam.fromKey ? spotOf(cam.fromKey) : undefined);
  if (!anchorSpot) return to;
  const e = progress(cam, now);
  const { from } = cam;
  const [ax, ay] = roomCenter(anchorSpot);
  const z = from.z * (to.z / from.z) ** e;
  const sx = lerp(ax * from.z + from.x, ax * to.z + to.x, e);
  const sy = lerp(ay * from.z + from.y, ay * to.z + to.y, e);
  return { z, x: sx - ax * z, y: sy - ay * z, zoomed: lerp(from.zoomed, to.zoomed, e) };
}
