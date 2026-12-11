import type { Activity, ActivityLook, Helper, Office } from '../shared/village.ts';
import { type House, helperKey } from './houses.ts';
import type { Spot } from './layout.ts';
import { QUALITY, type Quality } from './quality.ts';
import { companionTier, officeTier } from './scene/character.ts';
import type { Tier } from './scene/claude.ts';
import { type Decor, makeDecor } from './scene/decor.ts';
import { DOVE_END, DOVE_OUT } from './scene/dove.ts';
import { FLYER_END, type FlyerKind } from './scene/flyer.ts';
import { P, type Pt } from './scene/iso.ts';
import { clamp } from './scene/math.ts';
import { createFx, emit, type Fx } from './scene/particles.ts';
import { RUG } from './scene/room.ts';
import {
  type Body,
  bodyAt,
  CHAIR,
  type Facing,
  helperPlaces,
  helperSize,
  ownPlace,
  type Place,
  type Seat,
  stationFor,
} from './stations.ts';
import type { PerfMs, WallMs } from './time.ts';

export type VisualAct = ActivityLook | { kind: 'idle'; variant: 'lounge' | 'rest' | 'celebrate' };
type ActKey<A extends VisualAct> = A extends VisualAct ? `${A['kind']}/${A['variant']}` : never;
export type VisualKey = ActKey<VisualAct>;
export type VisualActivity = VisualAct & Pick<Activity, 'since' | 'detail'>;
type VisualHelper = Omit<Helper, 'activity'> & { activity: VisualActivity };

// A character on the floor, in tile units. `seat` is the seat it gets on or off, and `seated` how far it has sat
// down there: 0 stands on the floor, 1 sits.
export type Walker = { x: number; y: number; face: Facing; walking: boolean; seat: Seat | null; seated: number };

// A drawn helper, or the main agent of a partner session in a project house (`partner`, its full look and size). It
// outlives its helper to walk back into the rune circle and vanish there at `gone` (client ms).
export type HelperSprite = Walker & {
  helper: VisualHelper;
  partner: boolean;
  tier: Tier;
  fx: Fx;
  seed: number;
  place: Place;
  born: number;
  leaving: boolean;
  gone: number | null;
};

export const HELPER_FADE_MS = 500;

// Cached drawings of the parts of an office that do not move; the scene fills them.
export type Layers = { back: OffscreenCanvas; front: OffscreenCanvas; px: number };

// What the client keeps per office beside the wire `Office`: the character's walk, effects and caches.
export type Room = Walker & {
  key: string;
  office: House;
  decor: Decor;
  tier: Tier;
  fx: Fx;
  target: Pt;
  wanderAt: number;
  // The activity the character acts out, and since when (client ms).
  act: VisualActivity;
  actAt: number;
  seen: Map<string, Activity>;
  dove: { at: number; sender: string } | null;
  letter: { until: number; recipient: string } | null;
  // A paper plane or rocket on its way out of the window, from `at` (client ms).
  flyer: { kind: FlyerKind; at: number } | null;
  // Darkness ranges from 0 to 1 when the room sleeps.
  dark: number;
  hover: number;
  catAt: number | null;
  // When the island appeared on screen (client ms); it rises and fades in from then.
  born: number;
  gone: number | null;
  layers: Map<string, Layers>;
  // Where the island floats in the village; it glides towards its place in the layout. Null before the first layout.
  spot: Spot | null;
  // Keys distinguish helpers from partner sessions.
  helpers: Map<string, HelperSprite>;
};

const ARRIVE_MS = 3500;
const CELEBRATE_MS = 2600;
const SLEEP_AFTER_MS = 120_000;
// The flyer leaves the terminal a moment after the command starts.
const FLYER_DELAY_MS = 900;
const LEAVE_FADE_AT = 3800;
const ROOM_FADE_MS = 800;

// The activity to act out. `wall` is Date.now(), the clock of the wire times. A waiting session reads on the rug
// until its first task; a finished turn gets a short cheer and a quiet rest on the rug before sleep.
export function visualAct(o: Office, wall: WallMs): VisualActivity {
  const { kind, variant, since } = o.activity;
  if (o.leaving) return { ...o.activity, kind: 'leave', variant: '' };
  if (kind === 'arrive' && wall - since > ARRIVE_MS) return { ...o.activity, kind: 'idle', variant: 'lounge' };
  if (kind === 'idle' && variant === 'done' && wall - since < CELEBRATE_MS)
    return { ...o.activity, variant: 'celebrate' };
  if (kind === 'idle' && variant !== 'error' && wall - since < SLEEP_AFTER_MS)
    return { ...o.activity, variant: 'rest' };
  return o.activity;
}

export const sessionKey = (key: string): string => `session:${key}`;

function createRoom(o: House, now: number, quality: Quality): Room {
  const decor = makeDecor(o.key);
  const start = stationFor({ kind: 'arrive', variant: '' });
  const r: Room = {
    key: o.key,
    office: o,
    decor,
    tier: officeTier(o.agent, o.model),
    fx: createFx(),
    x: start.x,
    y: start.y,
    face: 1,
    walking: false,
    seat: null,
    seated: 0,
    target: [start.x, start.y],
    wanderAt: 0,
    act: { kind: 'arrive', variant: '', detail: '', since: o.activity.since },
    actAt: now,
    seen: new Map(),
    dove: null,
    letter: null,
    flyer: null,
    dark: 0,
    hover: 0,
    catAt: null,
    born: now,
    gone: null,
    layers: new Map(),
    spot: null,
    helpers: new Map(),
  };
  const [sx, sy] = P(r.x, r.y);
  const sparks = 18 * QUALITY[quality].sparkRate;
  for (let k = 0; k < sparks; k++) {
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

// The puff of sparks in which a helper appears and vanishes.
function poof(fx: Fx, x: number, y: number, quality: Quality): void {
  const [px, py] = P(x, y, 10);
  const sparks = 12 * QUALITY[quality].sparkRate;
  for (let k = 0; k < sparks; k++) {
    emit(fx, {
      type: 'spark',
      x: px + (Math.random() - 0.5) * 16,
      y: py - Math.random() * 14,
      vx: (Math.random() - 0.5) * 30,
      vy: -10 - Math.random() * 20,
      life: 0.9,
      size: 1.8,
      color: '#ffd6c4',
    });
  }
}

// Brings the rooms in line with the offices; a room without its office fades out, then goes.
export function syncRooms(rooms: Map<string, Room>, offices: House[], now: PerfMs, quality: Quality): void {
  const seen = new Set<string>();
  for (const o of offices) {
    seen.add(o.key);
    let r = rooms.get(o.key);
    if (!r) {
      r = createRoom(o, now, quality);
      rooms.set(o.key, r);
    }
    if (o.agent !== r.office.agent || o.model !== r.office.model) r.tier = officeTier(o.agent, o.model);
    if (o.lead.key !== r.office.lead.key) r.helpers.delete(sessionKey(o.lead.key));
    r.office = o;
    r.gone = null;
    syncFlights(r, now);
  }
  for (const [key, r] of rooms) {
    if (seen.has(key)) continue;
    r.gone ??= now;
    if (now - r.gone > ROOM_FADE_MS) rooms.delete(key);
  }
}

function syncFlights(r: Room, now: number): void {
  const { office: o } = r;
  const activities = new Map<string, Activity>();
  for (const p of o.partners) activities.set(sessionKey(p.key), p.activity);
  for (const h of o.helpers) activities.set(helperKey(h.owner, h.id), h.activity);
  if (!o.leaving) activities.set(sessionKey(o.lead.key), o.activity);
  const changes = [...activities].filter(([key, a]) => {
    const seen = r.seen.get(key);
    return a.since !== seen?.since || a.kind !== seen.kind || a.variant !== seen.variant;
  });
  changes.sort(([, a], [, b]) => a.since - b.since);
  for (const [sender, a] of changes) {
    if (a.kind === 'thinking' && a.variant === 'prompt' && r.seen.size > 0) {
      r.dove = { sender, at: now };
      r.letter = { recipient: sender, until: now + 4500 };
    }
    if (a.kind === 'mail') r.dove = { sender, at: now - DOVE_OUT * 1000 };
    if (a.kind === 'terminal' && (a.variant === 'push' || a.variant === 'deploy') && r.seen.size > 0)
      r.flyer = { kind: a.variant === 'push' ? 'plane' : 'rocket', at: now + FLYER_DELAY_MS };
  }
  r.seen = activities;
}

// Moves a character one frame towards its target; false once it stands there.
function walk(w: Walker, [tx, ty]: Pt, dt: number): boolean {
  const dx = tx - w.x;
  const dy = ty - w.y;
  const dist = Math.hypot(dx, dy);
  w.walking = dist > 0.04;
  if (!w.walking) return false;
  const k = Math.min(1, (2.6 * dt) / dist);
  w.x += dx * k;
  w.y += dy * k;
  if (Math.abs(dx - dy) > 0.02) w.face = dx - dy > 0 ? 1 : -1;
  return true;
}

// Seconds a character takes to sit down or to get up.
const SIT_S = 0.35;

// Sits the character down on `seat`, the seat it stands at, and gets it up when it has none.
function settle(w: Walker, seat: Seat | null, dt: number): void {
  if (seat) w.seat = seat;
  w.seated = clamp(w.seated + (seat ? dt : -dt) / SIT_S, 0, 1);
  if (w.seated === 0) w.seat = null;
}

// Takes a character one frame towards `target` and onto the seat there: it gets off another seat, walks, and sits
// down. False once it has arrived.
function go(w: Walker, target: Pt, seat: Seat | null, dt: number): boolean {
  if (w.seat && w.seat !== seat) {
    settle(w, null, dt);
    w.walking = true;
    return true;
  }
  if (walk(w, target, dt)) return true;
  settle(w, seat, dt);
  return false;
}

export function isAsleep({ kind, variant }: VisualAct): boolean {
  return kind === 'idle' && variant !== 'lounge' && variant !== 'rest' && variant !== 'celebrate';
}

function roomAsleep(r: Room): boolean {
  return (
    !r.walking &&
    isAsleep(r.act) &&
    [...r.helpers.values()].every((s) => !s.leaving && !s.walking && isAsleep(s.helper.activity))
  );
}

// Walks the character towards the station of its activity, and the helpers towards theirs.
export function updateRoom(r: Room, dt: number, now: PerfMs, wall: WallMs, quality: Quality): void {
  const a = visualAct(r.office, wall);
  if (a.kind !== r.act.kind || a.variant !== r.act.variant) {
    r.actAt = now;
  }
  r.act = a;
  const st = stationFor(a);
  if (st.wander) {
    if (now > r.wanderAt) {
      r.wanderAt = now + 1600 + Math.random() * 1400;
      r.target = [3.6 + Math.random() * 3, 4.2 + Math.random() * 3];
    }
  } else r.target = [st.x, st.y];
  const own = ownPlace(st);
  if (!go(r, r.target, own.seat, dt) && !st.wander) r.face = st.face;
  if (r.flyer && now - r.flyer.at >= FLYER_END * 1000) r.flyer = null;
  if (r.dove !== null && now - r.dove.at >= DOVE_END * 1000) r.dove = null;
  updateHelpers(r, bodyAt({ ...own, x: r.target[0], y: r.target[1] }, r.tier.size), dt, now, wall, quality);
  r.dark += ((roomAsleep(r) ? 1 : 0) - r.dark) * Math.min(1, dt * 1.4);
}

// A partner session's main agent, acted out like the house's own.
function partnerHelper(o: Office, wall: WallMs): VisualHelper {
  return {
    id: o.key,
    agent: o.agent,
    type: o.name,
    activity: visualAct(o, wall),
    errorAt: o.errorAt,
  };
}

// Helpers appear in the rune circle with sparks, walk to their spots, and leave the same way.
function updateHelpers(r: Room, main: Body, dt: number, now: PerfMs, wall: WallMs, quality: Quality): void {
  const size = helperSize(r.office.helpers.length);
  const place = helperPlaces(main);
  const members = [
    ...r.office.partners.map((o) => ({
      helper: partnerHelper(o, wall),
      key: sessionKey(o.key),
      tier: officeTier(o.agent, o.model),
      partner: true,
    })),
    ...r.office.helpers.map((h) => ({
      helper: h,
      key: helperKey(h.owner, h.id),
      tier: companionTier(h.agent, h.type, size),
      partner: false,
    })),
  ];
  for (const s of r.helpers.values()) s.leaving = true;
  for (const { helper: h, key, tier, partner } of members) {
    const p = place(stationFor(h.activity), tier.size);
    const s = r.helpers.get(key);
    if (s) {
      Object.assign(s, { helper: h, tier, place: p, leaving: false, gone: null });
    } else {
      const [x, y] = RUG;
      const fx = createFx();
      const seed = Math.random() * 10;
      r.helpers.set(key, {
        x,
        y,
        face: 1,
        walking: false,
        seat: null,
        seated: 0,
        helper: h,
        partner,
        tier,
        fx,
        seed,
        place: p,
        born: now,
        leaving: false,
        gone: null,
      });
      poof(r.fx, x, y, quality);
    }
  }
  for (const [id, s] of r.helpers) {
    if (s.leaving) {
      if (go(s, RUG, null, dt)) continue;
      if (s.gone === null) {
        s.gone = now;
        poof(r.fx, s.x, s.y, quality);
      }
      if (now - s.gone > HELPER_FADE_MS) r.helpers.delete(id);
    } else if (!go(s, [s.place.x, s.place.y], s.place.seat, dt)) s.face = s.place.face;
  }
}

// Opacity of the whole island: rises in, fades after the leave wave, fades when its office is gone.
export function roomAlpha(r: Room, now: number): number {
  let a = clamp((now - r.born) / 900, 0, 1);
  if (r.act.kind === 'leave') a = Math.min(a, clamp(1 - (now - r.actAt - LEAVE_FADE_AT) / 2500, 0, 1));
  if (r.gone !== null) a = Math.min(a, clamp(1 - (now - r.gone) / ROOM_FADE_MS, 0, 1));
  return a;
}

// A resting house: its character is idle and no helper or partner session works in it.
export const isResting = (r: Room): boolean =>
  r.act.kind === 'idle' &&
  r.office.helpers.length === 0 &&
  [...r.helpers.values()].every((s) => s.leaving || s.helper.activity.kind === 'idle');

function activityRank(a: VisualAct): number {
  if (a.kind === 'asking') return 5;
  if (a.kind === 'leave') return 0;
  if (a.kind === 'arrive') return 3;
  if (a.kind !== 'idle') return 4;
  if (a.variant === 'celebrate' || a.variant === 'error') return 3;
  return isAsleep(a) ? 1 : 2;
}

export function compareActivities(a: VisualActivity, b: VisualActivity): number {
  return activityRank(b) - activityRank(a) || b.since - a.since;
}

export function roomActivity(r: Room) {
  const helpers = [...r.helpers.values()];
  const residents = [
    { activity: r.act, errorAt: r.office.errorAt, walker: r },
    ...helpers
      .filter((s) => !s.leaving)
      .map((s) => ({ activity: s.helper.activity, errorAt: s.helper.errorAt, walker: s })),
  ];
  const desk = residents.filter(
    ({ activity: a }) =>
      a.kind === 'coding' || a.kind === 'terminal' || (a.kind === 'reading' && a.variant !== 'image'),
  );
  const monitor =
    desk.find(({ walker }) => walker.seat === CHAIR) ??
    desk.find(({ activity }) => activity.kind !== 'reading') ??
    desk[0];
  const acts = residents.map(({ activity }) => activity);
  const status = acts.reduce((a, b) => (compareActivities(a, b) > 0 ? b : a), r.act);
  return {
    status,
    monitor: monitor ? { activity: monitor.activity, errorAt: monitor.errorAt } : null,
    asleep: roomAsleep(r),
    coffee: acts.some((a) => a.kind === 'coding'),
    bookshelf: acts.some((a) => a.kind === 'reading' || a.kind === 'searching'),
    portal: acts.some((a) => a.kind === 'magic'),
    summon: acts.some((a) => a.kind === 'summon'),
    alert: acts.some((a) => a.kind === 'asking'),
    install: acts.some((a) => a.kind === 'terminal' && a.variant === 'install'),
    chairUse: helpers.reduce(
      (use, s) => (s.seat === CHAIR ? Math.max(use, s.seated) : use),
      r.seat === CHAIR ? r.seated : 0,
    ),
  };
}

export type RoomActivity = ReturnType<typeof roomActivity>;
