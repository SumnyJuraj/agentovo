import type { ActivityKind } from '../shared/village.ts';
import type { VisualAct, VisualKey } from './rooms.ts';
import { P } from './scene/iso.ts';

export type Pose =
  | 'walk'
  | 'still'
  | 'type'
  | 'tap'
  | 'book'
  | 'letter'
  | 'magnify'
  | 'telescope'
  | 'chalk'
  | 'look'
  | 'point'
  | 'wand'
  | 'wave'
  | 'cheer'
  | 'chin'
  | 'broom';

// A seat: its middle in tiles and its height in pixels. `back` tells that it faces away from the viewer, so a
// character on it shows its back.
export type Seat = { x: number; y: number; z: number; back: boolean };

// A place in the room in tile units. `face` 1 looks to the right wall, -1 to the left wall.
// `seat` is the seat a character gets on from there. `wander` walks around the room.
// `side` is a second spot next to it, where a helper stands when the first is held.
export type Facing = 1 | -1;

type Station = {
  x: number;
  y: number;
  side: [number, number];
  face: Facing;
  pose: Pose;
  glasses?: boolean;
} & ({ seat: Seat; wander?: never } | { seat?: never; wander: true } | { seat?: never; wander?: never });

export const CHAIR: Seat = { x: 1.75, y: 5.3, z: 30, back: true };

// The one computer, on the desk: code and commands are typed there, from the desk chair. The character gets on
// the chair from behind it.
const PC: Station = { x: 2.8, y: 5.3, side: [3.8, 4.0], face: -1, pose: 'type', seat: CHAIR };

const ST: Record<ActivityKind, Station> = {
  arrive: { x: 4.6, y: 6.4, side: [5.8, 5.0], face: 1, pose: 'wave' },
  idle: { x: 6.7, y: 7.15, side: [7.6, 8.5], face: 1, pose: 'still' },
  thinking: { x: 4.6, y: 6.2, side: [5.8, 4.8], face: 1, pose: 'chin' },
  coding: PC,
  reading: { x: 1.75, y: 1.8, side: [3.2, 0.6], face: -1, pose: 'book', glasses: true },
  searching: { x: 1.8, y: 2.2, side: [4.2, 2.8], face: -1, pose: 'magnify', glasses: true },
  web: { x: 2.45, y: 1.74, side: [3.9, 2.24], face: 1, pose: 'telescope', glasses: true },
  terminal: PC,
  planning: { x: 6.4, y: 1.6, side: [5.0, 2.8], face: 1, pose: 'chalk' },
  magic: { x: 8.4, y: 1.9, side: [7.0, 3.2], face: 1, pose: 'wand' },
  mail: { x: 3.7, y: 1.5, side: [2.4, 2.8], face: 1, pose: 'letter' },
  summon: { x: 4.4, y: 4.2, side: [3.0, 5.4], face: 1, pose: 'wand' },
  asking: { x: 5.8, y: 8.7, side: [7.4, 7.6], face: 1, pose: 'wave' },
  compact: { x: 5, y: 5.6, side: [6.2, 4.2], face: 1, pose: 'broom', wander: true },
  leave: { x: 6.2, y: 9.6, side: [7.4, 8.2], face: 1, pose: 'wave' },
};

const LOUNGE: Station = { x: 6.5, y: 7.1, side: [7.6, 8.5], face: -1, pose: 'book' };

// Variants that act elsewhere or in another pose than their kind. `idle/lounge` waits for the first task,
// `idle/rest` waits for the next task, and `idle/celebrate` cheers for a finished turn; the client derives all
// three from the time (see `rooms.ts`).
const VARIANTS = new Map<string, Station>(
  Object.entries({
    'reading/image': { x: 9.0, y: 4.75, side: [7.1, 5.5], face: 1, pose: 'magnify', glasses: true },
    'terminal/watch': { ...PC, pose: 'still' },
    'terminal/stop': { ...PC, pose: 'tap' },
    'planning/read': { ...ST.planning, pose: 'look' },
    'asking/plan': { ...ST.planning, pose: 'point' },
    'idle/lounge': LOUNGE,
    'idle/rest': LOUNGE,
    'idle/celebrate': { x: 4.8, y: 6.2, side: [6.1, 4.9], face: 1, pose: 'cheer' },
  } satisfies Partial<Record<VisualKey, Station>>),
);

export function stationFor(a: VisualAct): Station {
  return VARIANTS.get(`${a.kind}/${a.variant}`) ?? ST[a.kind];
}

// Where a character stands, and the seat it gets on from there: tile position, facing and the seat.
export type Place = { x: number; y: number; face: Facing; seat: Seat | null };

// The station's own spot, with its seat.
export const ownPlace = (st: Station): Place => ({ x: st.x, y: st.y, face: st.face, seat: st.seat ?? null });

// Free floor for a helper whose station and side spot are both held.
const WAIT: [number, number][] = [
  [4.0, 3.6],
  [6.6, 4.2],
  [3.4, 6.4],
  [5.6, 7.4],
  [6.5, 6.9],
  [3.4, 8.6],
  [5.2, 2.6],
  [7.8, 3.9],
  [9.2, 7.2],
  [7.0, 9.4],
  [2.6, 6.6],
];

// Half the body width and the height of a character of size 1, in room pixels.
const HALF_WIDTH = 22;
const HEIGHT = 39;
// The size of each helper against the main character's size 1; a crowd of helpers shrinks to fit the room.
export const helperSize = (count: number): number => (count <= 4 ? 0.6 : Math.max(0.35, 0.6 * Math.sqrt(4 / count)));

// A character in the room: tile position and size.
export type Body = { x: number; y: number; size: number };

// A character of a size that has arrived at a place: on its seat, else on the floor.
export const bodyAt = (p: Place, size: number): Body => ({ x: p.seat?.x ?? p.x, y: p.seat?.y ?? p.y, size });

// How far apart two characters stand on screen, against the room they need side by side or with the front one
// below the feet of the one behind; 1 or more means they do not overlap.
export function clearance(a: Body, b: Body): number {
  const [ax, ay] = P(a.x, a.y);
  const [bx, by] = P(b.x, b.y);
  const front = ay > by ? a : b;
  return Math.max(Math.abs(ax - bx) / (HALF_WIDTH * (a.size + b.size)), Math.abs(ay - by) / (HEIGHT * front.size));
}

// Gives helpers in turn a place at their station, else its side spot, else free floor facing the station.
// `main` is where the main character goes; each call gets the station and the size of the next helper. When every
// spot overlaps someone, the one with the most room wins.
export function helperPlaces(main: Body): (st: Station, size: number) => Place {
  const held: Body[] = [main];
  return (st, size) => {
    const toward = (x: number, y: number): Facing => (st.x - st.y >= x - y ? 1 : -1);
    const spots: Place[] = [
      ownPlace(st),
      { x: st.side[0], y: st.side[1], face: st.face, seat: null },
      ...WAIT.map(([x, y]): Place => ({ x, y, face: toward(x, y), seat: null })),
    ];
    const room = (p: Place) => Math.min(...held.map((h) => clearance(bodyAt(p, size), h)));
    const place = spots.find((p) => room(p) >= 1) ?? spots.reduce((a, b) => (room(b) > room(a) ? b : a));
    held.push(bodyAt(place, size));
    return place;
  };
}
