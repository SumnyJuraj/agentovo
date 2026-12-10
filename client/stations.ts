import type { Activity, ActivityKind } from '../shared/village.ts';
import { P } from './scene/iso.ts';

export type Pose =
  | 'walk'
  | 'type'
  | 'book'
  | 'letter'
  | 'magnify'
  | 'telescope'
  | 'hammer'
  | 'chalk'
  | 'wand'
  | 'wave'
  | 'tea'
  | 'chin'
  | 'broom';

// A place in the room in tile units. `face` 1 looks to the right wall, -1 to the left wall.
// `sit` is the seat height in pixels; `wander` walks around the room.
// `side` is a second spot next to it, where a helper stands when the first is held.
export type Station = {
  x: number;
  y: number;
  side: [number, number];
  face: 1 | -1;
  pose: Pose;
  sit?: number;
  glasses?: boolean;
  wander?: boolean;
};

const ST: Record<ActivityKind, Station> = {
  arrive: { x: 4.6, y: 6.4, side: [5.8, 5.0], face: 1, pose: 'wave' },
  idle: { x: 7.6, y: 6.75, side: [6.2, 8.0], face: -1, pose: 'tea', sit: 19 },
  thinking: { x: 4.6, y: 6.2, side: [5.8, 4.8], face: 1, pose: 'chin' },
  coding: { x: 2.2, y: 5.3, side: [3.6, 4.0], face: -1, pose: 'type', sit: 26 },
  reading: { x: 1.75, y: 1.8, side: [3.2, 0.6], face: -1, pose: 'book', glasses: true },
  searching: { x: 1.8, y: 2.2, side: [4.2, 2.8], face: -1, pose: 'magnify', glasses: true },
  web: { x: 3.35, y: 2.2, side: [4.8, 1.0], face: 1, pose: 'telescope', glasses: true },
  terminal: { x: 2.05, y: 8.5, side: [3.2, 7.0], face: -1, pose: 'hammer' },
  planning: { x: 6.4, y: 1.6, side: [5.0, 2.8], face: 1, pose: 'chalk' },
  magic: { x: 8.4, y: 1.9, side: [7.0, 3.2], face: 1, pose: 'wand' },
  mail: { x: 3.7, y: 1.5, side: [2.4, 2.8], face: 1, pose: 'letter' },
  summon: { x: 4.4, y: 4.2, side: [3.0, 5.4], face: 1, pose: 'wand' },
  asking: { x: 5.8, y: 8.7, side: [7.4, 7.6], face: 1, pose: 'wave' },
  compact: { x: 5, y: 5.6, side: [6.2, 4.2], face: 1, pose: 'broom', wander: true },
  leave: { x: 6.2, y: 9.6, side: [7.4, 8.2], face: 1, pose: 'wave' },
};

const GLOBE: Station = { x: 2.5, y: 2.1, side: [1.2, 3.4], face: 1, pose: 'magnify', glasses: true };

export function stationFor(a: Pick<Activity, 'kind' | 'variant'>): Station {
  if (a.kind === 'web' && a.variant === 'fetch') return GLOBE;
  return ST[a.kind];
}

// Where a character stands: tile position, facing, and the seat height in pixels (0 stands).
export type Place = { x: number; y: number; face: 1 | -1; sit: number };

// Free floor for a helper whose station and side spot are both held.
const WAIT: [number, number][] = [
  [4.0, 3.6],
  [6.6, 4.2],
  [3.4, 6.4],
  [5.6, 7.4],
  [8.0, 8.4],
  [3.4, 8.6],
  [5.2, 2.6],
  [9.0, 4.2],
  [9.2, 7.2],
  [7.0, 9.4],
  [2.6, 6.6],
];

// Half the body width and the height of a character of size 1, in room pixels.
const HALF_WIDTH = 22;
const HEIGHT = 39;
// The size of each helper against the main character's size 1; a crowd of helpers shrinks to fit the room.
export const helperSize = (count: number): number => (count <= 4 ? 0.6 : Math.max(0.35, 0.6 * Math.sqrt(4 / count)));

// A character on the floor: tile position and size.
type Body = { x: number; y: number; size: number };

// How far apart two characters stand on screen, against the room they need side by side or with the front one
// below the feet of the one behind; 1 or more means they do not overlap.
export function clearance(a: Body, b: Body): number {
  const [ax, ay] = P(a.x, a.y);
  const [bx, by] = P(b.x, b.y);
  const front = ay > by ? a : b;
  return Math.max(Math.abs(ax - bx) / (HALF_WIDTH * (a.size + b.size)), Math.abs(ay - by) / (HEIGHT * front.size));
}

// Gives helpers in turn a place at their station, else its side spot, else free floor facing the station.
// `main` is where the main character goes; `size` is the helpers' size. When every spot overlaps someone,
// the one with the most room wins.
export function helperPlaces(main: Body, size: number): (st: Station) => Place {
  const held: Body[] = [main];
  return (st) => {
    const toward = (x: number, y: number): 1 | -1 => (st.x - st.y >= x - y ? 1 : -1);
    const spots: Place[] = [
      { x: st.x, y: st.y, face: st.face, sit: st.sit ?? 0 },
      { x: st.side[0], y: st.side[1], face: st.face, sit: 0 },
      ...WAIT.map(([x, y]): Place => ({ x, y, face: toward(x, y), sit: 0 })),
    ];
    const room = (p: Place) => Math.min(...held.map((h) => clearance({ ...p, size }, h)));
    const place = spots.find((p) => room(p) >= 1) ?? spots.reduce((a, b) => (room(b) > room(a) ? b : a));
    held.push({ ...place, size });
    return place;
  };
}
