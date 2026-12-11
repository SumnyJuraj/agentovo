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
type Camera = {
  from: View;
  to: View | null;
  fromKey: string | null;
  key: string | null;
  anchor: Spot | null;
  start: number;
};

export function createCamera(): Camera {
  return { from: OVERVIEW, to: OVERVIEW, fromKey: null, key: null, anchor: null, start: 0 };
}

// Starts a glide to the room of `key`, or out to the village for null, from wherever the camera is.
export function aim(cam: Camera, key: string | null, current: View, anchor: Spot | null, now: number): void {
  cam.from = current;
  cam.to = null;
  cam.fromKey = cam.key;
  cam.key = key;
  cam.anchor = anchor;
  cam.start = now;
}

// Progress of the glide, eased: 0 at its start, 1 at its end.
export const progress = (cam: Camera, now: number): number => easeInOut(clamp((now - cam.start) / MOVE_MS, 0, 1));

export function setDestination(cam: Camera, target: Spot | undefined, area: Box, current: View, now: number): void {
  const to = target ? roomView(target, area) : OVERVIEW;
  if (cam.to) {
    if (cam.to.x === to.x && cam.to.y === to.y && cam.to.z === to.z && cam.to.zoomed === to.zoomed) return;
    if (progress(cam, now) === 1) cam.fromKey = null;
    cam.from = current;
    cam.start = now;
  }
  cam.to = to;
  cam.anchor = target ?? cam.anchor;
}

export function viewAt(cam: Camera, now: number): View {
  const { from, to, anchor } = cam;
  if (!to) return from;
  const e = progress(cam, now);
  if (e === 1) return to;
  const [ax, ay] = anchor ? roomCenter(anchor) : [0, 0];
  const z = from.z * (to.z / from.z) ** e;
  const sx = lerp(ax * from.z + from.x, ax * to.z + to.x, e);
  const sy = lerp(ay * from.z + from.y, ay * to.z + to.y, e);
  return { z, x: sx - ax * z, y: sy - ay * z, zoomed: lerp(from.zoomed, to.zoomed, e) };
}
