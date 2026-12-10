import type { Activity, Office } from '../shared/village.ts';
import { parseModel } from './model.ts';
import { type Tier, tierOf } from './scene/claude.ts';
import { type Decor, makeDecor } from './scene/decor.ts';
import { DOVE_OUT } from './scene/dove.ts';
import { P } from './scene/iso.ts';
import { clamp } from './scene/math.ts';
import { createFx, emit, type Fx } from './scene/particles.ts';
import { stationFor } from './stations.ts';

export type Act = Pick<Activity, 'kind' | 'variant'>;

// Cached drawings of the parts of an office that do not move; the scene fills them.
export type Layers = { back: OffscreenCanvas; front: OffscreenCanvas };

// What the client keeps per office beside the wire `Office`: the character's walk, effects and caches.
export type Room = {
  key: string;
  office: Office;
  decor: Decor;
  tier: Tier;
  fx: Fx;
  x: number;
  y: number;
  face: number;
  walking: boolean;
  target: [number, number];
  wanderAt: number;
  // The activity the character acts out, and since when (client ms).
  act: Act;
  actAt: number;
  // `since` of the last office activity the room reacted to.
  seen: number;
  // Start of the dove's flight (client ms), when one flies.
  dove: number | null;
  letterUntil: number;
  born: number;
  gone: number;
  layers: Map<string, Layers>;
};

const ARRIVE_MS = 3500;
const LEAVE_FADE_AT = 3800;
const ROOM_FADE_MS = 800;

// The activity to act out. `wall` is Date.now(), the clock of the wire times.
function visualAct(o: Office, wall: number): Act {
  if (o.leaving) return { kind: 'leave', variant: '' };
  if (o.activity.kind === 'arrive' && wall - o.activity.since > ARRIVE_MS) return { kind: 'idle', variant: '' };
  return o.activity;
}

function createRoom(o: Office, now: number): Room {
  const decor = makeDecor(o.key);
  const start = stationFor({ kind: 'arrive', variant: '' });
  const r: Room = {
    key: o.key,
    office: o,
    decor,
    tier: tierOf(parseModel(o.model).family),
    fx: createFx(),
    x: start.x,
    y: start.y,
    face: 1,
    walking: false,
    target: [start.x, start.y],
    wanderAt: 0,
    act: { kind: 'arrive', variant: '' },
    actAt: now,
    seen: 0,
    dove: null,
    letterUntil: 0,
    born: now,
    gone: 0,
    layers: new Map(),
  };
  const [sx, sy] = P(r.x, r.y);
  for (let k = 0; k < 18; k++) {
    const vx = (Math.random() - 0.5) * 40;
    emit(r.fx, {
      type: 'spark',
      x: sx + (Math.random() - 0.5) * 30,
      y: sy - 20 - Math.random() * 30,
      vx,
      vy: -Math.random() * 30,
      life: 1.2,
      size: 2.5,
      color: '#fff3a0',
    });
  }
  return r;
}

// Brings the rooms in line with the offices; a room without its office fades out, then goes.
export function syncRooms(rooms: Map<string, Room>, offices: Office[], now: number): void {
  const seen = new Set<string>();
  for (const o of offices) {
    seen.add(o.key);
    let r = rooms.get(o.key);
    if (!r) {
      r = createRoom(o, now);
      rooms.set(o.key, r);
    }
    if (o.model !== r.office.model) r.tier = tierOf(parseModel(o.model).family);
    r.office = o;
    r.gone = 0;
    const a = o.activity;
    if (a.since !== r.seen) {
      if (a.kind === 'thinking' && a.variant === 'prompt' && r.seen !== 0) {
        r.dove = now;
        r.letterUntil = now + 4500;
      }
      if (a.kind === 'mail') r.dove = now - DOVE_OUT * 1000;
      r.seen = a.since;
    }
  }
  for (const [key, r] of rooms) {
    if (seen.has(key)) continue;
    if (!r.gone) r.gone = now;
    if (now - r.gone > ROOM_FADE_MS) rooms.delete(key);
  }
}

// Walks the character towards the station of its activity.
export function updateRoom(r: Room, dt: number, now: number, wall: number): void {
  const a = visualAct(r.office, wall);
  if (a.kind !== r.act.kind || a.variant !== r.act.variant) {
    r.act = a;
    r.actAt = now;
  }
  const st = stationFor(a);
  if (st.wander) {
    if (now > r.wanderAt) {
      r.wanderAt = now + 1600 + Math.random() * 1400;
      r.target = [3.6 + Math.random() * 3, 4.2 + Math.random() * 3];
    }
  } else r.target = [st.x, st.y];
  const dx = r.target[0] - r.x;
  const dy = r.target[1] - r.y;
  const dist = Math.hypot(dx, dy);
  if (dist > 0.04) {
    const k = Math.min(1, (2.6 * dt) / dist);
    r.x += dx * k;
    r.y += dy * k;
    r.walking = true;
    if (Math.abs(dx - dy) > 0.02) r.face = dx - dy > 0 ? 1 : -1;
  } else {
    r.walking = false;
    if (!st.wander) r.face = st.face;
  }
}

// Opacity of the whole island: rises in, fades after the leave wave, fades when its office is gone.
export function roomAlpha(r: Room, now: number): number {
  let a = clamp((now - r.born) / 900, 0, 1);
  if (r.act.kind === 'leave') a = Math.min(a, clamp(1 - (now - r.actAt - LEAVE_FADE_AT) / 2500, 0, 1));
  if (r.gone) a = Math.min(a, clamp(1 - (now - r.gone) / ROOM_FADE_MS, 0, 1));
  return a;
}
