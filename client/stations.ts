import type { Activity, ActivityKind } from '../shared/village.ts';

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
export type Station = {
  x: number;
  y: number;
  face: 1 | -1;
  pose: Pose;
  sit?: number;
  glasses?: boolean;
  wander?: boolean;
};

const ST: Record<ActivityKind, Station> = {
  arrive: { x: 4.6, y: 6.4, face: 1, pose: 'wave' },
  idle: { x: 7.6, y: 6.75, face: -1, pose: 'tea', sit: 19 },
  thinking: { x: 4.6, y: 6.2, face: 1, pose: 'chin' },
  coding: { x: 2.2, y: 5.3, face: -1, pose: 'type', sit: 26 },
  reading: { x: 1.75, y: 1.8, face: -1, pose: 'book', glasses: true },
  searching: { x: 1.8, y: 2.2, face: -1, pose: 'magnify', glasses: true },
  web: { x: 3.35, y: 2.2, face: 1, pose: 'telescope', glasses: true },
  terminal: { x: 2.05, y: 8.5, face: -1, pose: 'hammer' },
  planning: { x: 6.4, y: 1.6, face: 1, pose: 'chalk' },
  magic: { x: 8.4, y: 1.9, face: 1, pose: 'wand' },
  mail: { x: 3.7, y: 1.5, face: 1, pose: 'letter' },
  summon: { x: 4.4, y: 4.2, face: 1, pose: 'wand' },
  asking: { x: 5.8, y: 8.7, face: 1, pose: 'wave' },
  compact: { x: 5, y: 5.6, face: 1, pose: 'broom', wander: true },
  leave: { x: 6.2, y: 9.6, face: 1, pose: 'wave' },
};

const GLOBE: Station = { x: 2.5, y: 2.1, face: 1, pose: 'magnify', glasses: true };

export function stationFor(a: Pick<Activity, 'kind' | 'variant'>): Station {
  if (a.kind === 'web' && a.variant === 'fetch') return GLOBE;
  return ST[a.kind];
}
