import { type Office, villageSchema } from '../shared/village.ts';
import { aim, createCamera, OVERVIEW, progress, setDestination, type View, viewAt } from './camera.ts';
import { createDemo } from './demo.ts';
import { loadDismissed, restoreActive, saveDismissed } from './dismissed.ts';
import { byId, context2d } from './dom.ts';
import { groupHouses, type House, waitingResidents } from './houses.ts';
import { createHud, type Placement } from './hud.ts';
import { grid, HEADER, ROOM, row, type Spot, villageBox } from './layout.ts';
import { arrange, loadOrder, moveTo, saveOrder } from './order.ts';
import { QUALITY } from './quality.ts';
import { isResting, type Room, roomActivity, roomAlpha, syncRooms, updateRoom, type VisualActivity } from './rooms.ts';
import { light } from './scene/color.ts';
import { setEssentialGlowsOnly } from './scene/glow.ts';
import { M, N, P, type Pt, WH } from './scene/iso.ts';
import { clamp, ease, lerp } from './scene/math.ts';
import { AREA, drawOffice, type Frame, hitsCat, residentAt, stepOfficeParticles } from './scene/office.ts';
import { drawSky, skyAt } from './scene/sky.ts';
import { createSettings, grouping, idleHouses, quality, sound } from './settings.ts';
import { createSound } from './sound.ts';
import { perfTime, wallTime } from './time.ts';
import { describe } from './words.ts';

const canvas = byId('scene', HTMLCanvasElement);
const panel = byId('panel', HTMLElement);
const g = context2d(canvas.getContext('2d'));

let houses: House[] = [];
let housesDirty = true;
let layoutDirty = true;
let orderDirty = true;
let orderedRooms: Room[] = [];

let width = 0;
let height = 0;
let dpr = 1;
let panelWidth = 0;
let renderAt: number | undefined;
function resize(): void {
  dpr = Math.min(window.devicePixelRatio || 1, QUALITY[quality.value].maxDpr);
  width = innerWidth;
  height = innerHeight;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  panelWidth = panel.offsetWidth;
  layoutDirty = true;
  renderAt = undefined;
  setEssentialGlowsOnly(g, quality.value === 'low');
}
addEventListener('resize', resize);
resize();

const rooms = new Map<string, Room>();
let serverOffices: Office[] = [];
let received = false;
let demo: ReturnType<typeof createDemo> | null = null;
const offices = (): Office[] => demo?.offices ?? serverOffices;
const dismissed = loadDismissed();

const cam = createCamera();
let view: View = OVERVIEW;
let frameNow = perfTime(performance.now());

let order = loadOrder();

const hud = createHud(startDemo, navigate, focus, dismissHouse);
const settings = createSettings(restoreHouses);
const audio = createSound();

grouping.onChange(() => {
  housesDirty = true;
});
idleHouses.onChange(() => {
  layoutDirty = true;
});
quality.onChange(() => {
  for (const room of rooms.values()) room.layers.clear();
  resize();
});

function startDemo(): void {
  demo = createDemo(wallTime());
  housesDirty = true;
  refreshHud();
}

function refreshHud(): void {
  const r = cam.key ? rooms.get(cam.key) : undefined;
  hud.update(offices(), r?.office ?? null, wallTime());
}

function dismissHouse(key: string): void {
  const r = rooms.get(key);
  if (!r || r.gone !== null || !isResting(r) || cam.key !== null || view.zoomed !== 0) return;
  const lead = r.office.lead;
  const project = lead.project || lead.key;
  const sessions = grouping.value === 'project' ? offices().filter((o) => (o.project || o.key) === project) : [lead];
  for (const o of sessions) dismissed.add(o.key);
  saveDismissed(dismissed);
  rooms.delete(key);
  housesDirty = true;
}

function restoreHouses(): void {
  dismissed.clear();
  saveDismissed(dismissed);
  housesDirty = true;
}

// Glides the camera into the room of `key`, or out to the village for null.
function focus(key: string | null): void {
  if (key === cam.key || (key !== null && rooms.get(key)?.gone !== null)) return;
  const anchor = cam.key ? (rooms.get(cam.key)?.spot ?? cam.anchor) : null;
  aim(cam, key, view, anchor, performance.now());
  layoutDirty = true;
  orderDirty = true;
  refreshHud();
}

// Some browsers, such as Safari on iOS outside a home-screen app, have no Notification API.
const canNotify = 'Notification' in window;

// A notification when an agent starts to wait while the tab is hidden; one per waiting spell.
const notified = new Map<string, number>();
function notify(list: Office[]): void {
  const waiting = waitingResidents(list);
  for (const { key, name, since } of waiting) {
    if (notified.get(key) === since) continue;
    notified.set(key, since);
    if (canNotify && document.hidden && Notification.permission === 'granted')
      new Notification(`${name} needs you`, { tag: key });
  }
  for (const key of notified.keys()) if (!waiting.some((o) => o.key === key)) notified.delete(key);
}
addEventListener(
  'click',
  () => {
    if (canNotify && Notification.permission === 'default') void Notification.requestPermission();
  },
  { once: true },
);

function connect(): void {
  hud.setConnection('connecting');
  const events = new EventSource('/events');
  events.onopen = () => hud.setConnection('open');
  events.onerror = () => hud.setConnection(events.readyState === EventSource.CLOSED ? 'closed' : 'connecting');
  events.onmessage = (e: MessageEvent<string>) => {
    let data: unknown;
    try {
      data = JSON.parse(e.data);
    } catch {
      console.warn('Invalid event stream JSON');
      return;
    }
    const village = villageSchema.safeParse(data);
    if (!village.success) {
      console.warn('Invalid village snapshot', village.error.issues);
      return;
    }
    serverOffices = village.data.offices;
    restoreActive(dismissed, serverOffices);
    received = true;
    housesDirty = true;
    notify(serverOffices);
    refreshHud();
  };
}

// Cached layout: big islands in the grid, resting ones in the idle row or hidden, each with its target spot.
let gridKeys: string[] = [];
let rowKeys: string[] = [];
let navigationKeys: string[] = [];
let rowSet = new Set<string>();
let hidden = new Set<string>();
const targets = new Map<string, Spot>();

function layOut(): void {
  if (received || demo) {
    const keys = arrange(
      order,
      [...rooms.values()].map((r) => r.office),
    );
    if (keys.length !== order.length || keys.some((key, index) => key !== order[index])) {
      order = keys;
      if (!demo) saveOrder(order);
    }
  }
  const sorted = order.flatMap((k) => rooms.get(k) ?? []);
  const mode = idleHouses.value;
  const resting = mode === 'show' ? [] : sorted.filter(isResting).map((r) => r.key);
  const restingSet = new Set(resting);
  const keys = sorted.map((r) => r.key);
  gridKeys = keys.filter((key) => !restingSet.has(key) || key === cam.key);
  rowKeys = mode === 'row' ? resting.filter((key) => key !== cam.key) : [];
  const nav = mode === 'row' ? [...keys.filter((key) => !restingSet.has(key)), ...resting] : gridKeys;
  navigationKeys = nav.filter((key) => rooms.get(key)?.gone === null);
  hud.showNavigation(cam.key !== null && navigationKeys.length > 1);
  rowSet = new Set(rowKeys);
  hidden = new Set(mode === 'hide' ? resting.filter((key) => key !== cam.key) : []);
  for (const key of hidden) {
    const r = rooms.get(key);
    if (r) r.spot = null;
  }
  const box = villageBox(width, height);
  targets.clear();
  const assign = (keys: string[], spots: Spot[]) => {
    for (const [i, key] of keys.entries()) {
      const spot = spots[i];
      if (spot) targets.set(key, spot);
    }
  };
  let gridBox = box;
  if (rowKeys.length) {
    const tray = row(rowKeys.length, box);
    assign(rowKeys, tray.spots);
    gridBox = { ...box, h: tray.top - box.y };
  }
  assign(gridKeys, grid(gridKeys.length, gridBox));
  layoutDirty = false;
  orderDirty = true;
}

// Islands glide to their places at this rate per second.
const GLIDE = 7;

// The island the person drags, and where they grabbed it relative to its origin (village pixels).
type Drag = { key: string; grabX: number; grabY: number; x: number; y: number; moved: boolean };
let press: Drag | null = null;
const DRAG_START_PX = 6;
const HOVER_LIFT = 5;

type Pointer = { x: number; y: number; sign: string | null };
let pointer: Pointer | null = null;

function scenePointer(e: MouseEvent): Pointer | null {
  const sign = e.target instanceof Element ? e.target.closest('.sign') : null;
  if (sign instanceof HTMLElement) return { x: e.clientX, y: e.clientY, sign: sign.dataset.house ?? null };
  return e.target === canvas ? { x: e.clientX, y: e.clientY, sign: null } : null;
}

function trackPointer(e: PointerEvent): void {
  pointer = e.pointerType === 'touch' ? null : scenePointer(e);
}

addEventListener('pointerover', trackPointer);
addEventListener('pointermove', trackPointer);
addEventListener('pointerout', (e) => {
  if (!e.relatedTarget) pointer = null;
});
addEventListener('blur', () => {
  pointer = null;
});

const toWorld = (x: number, y: number): [number, number] => [(x - view.x) / view.z, (y - view.y) / view.z];

function glide(dt: number): void {
  const k = 1 - Math.exp(-GLIDE * dt);
  for (const [key, t] of targets) {
    const r = rooms.get(key);
    if (!r) continue;
    if (!r.spot) {
      r.spot = { ...t };
      r.born = frameNow;
    } else if (press?.moved && press.key === key) {
      const [wx, wy] = toWorld(press.x, press.y);
      r.spot = { x: wx - press.grabX * r.spot.s, y: wy - press.grabY * r.spot.s, s: lerp(r.spot.s, t.s, k) };
    } else r.spot = { x: lerp(r.spot.x, t.x, k), y: lerp(r.spot.y, t.y, k), s: lerp(r.spot.s, t.s, k) };
  }
}

// Islands in drawing order: the zoomed room and a dragged island on top.
function drawOrder(): Room[] {
  if (orderDirty) {
    const list = order.flatMap((k) => (hidden.has(k) ? [] : (rooms.get(k) ?? [])));
    const top = (r: Room) => (r.key === press?.key && press.moved ? 2 : r.key === cam.key ? 1 : 0);
    orderedRooms = list.sort((a, b) => top(a) - top(b));
    orderDirty = false;
  }
  return orderedRooms;
}

// The wall and grass slab edges define the focused room's clickable outline.
const wallBack = -0.4;
const slabBase = -16;
const roomOutline = new Path2D();
for (const [i, [x, y]] of [
  P(wallBack, wallBack, WH),
  P(N, wallBack, WH),
  P(N, wallBack),
  P(N + M, -M),
  P(N + M, -M, slabBase),
  P(N + M, N + M, slabBase),
  P(-M, N + M, slabBase),
  P(-M, N + M),
  P(wallBack, N),
  P(wallBack, N, WH),
].entries()) {
  if (i === 0) roomOutline.moveTo(x, y);
  else roomOutline.lineTo(x, y);
}
roomOutline.closePath();

const roomBob = (r: Room) => Math.sin((frameNow / 1000) * 0.6 + r.decor.phase) * 4;
const roomRise = (r: Room) => (1 - ease(clamp((frameNow - r.born) / 900, 0, 1))) * 60;
const roomY = (r: Room, p: Spot) => p.y + (roomBob(r) + roomRise(r)) * p.s - HOVER_LIFT * r.hover;
const roomPoint = (r: Room, p: Spot, x: number, y: number): Pt => {
  const [wx, wy] = toWorld(x, y);
  return [(wx - p.x) / p.s, (wy - roomY(r, p)) / p.s];
};

function hit(x: number, y: number, sign: string | null = null): Room | null {
  if (sign !== null && cam.key === null) return rooms.get(sign) ?? null;
  const [wx, wy] = toWorld(x, y);
  if (cam.key !== null) {
    const r = rooms.get(cam.key);
    const p = r?.spot;
    if (!r || !p) return null;
    g.save();
    g.resetTransform();
    const [lx, ly] = roomPoint(r, p, x, y);
    const inside = g.isPointInPath(roomOutline, lx, ly);
    g.restore();
    return inside ? r : null;
  }
  const list = drawOrder();
  for (let i = list.length - 1; i >= 0; i--) {
    const r = list[i];
    if (!r) continue;
    const p = r.spot;
    if (!p || r.gone !== null) continue;
    const lx = (wx - p.x) / p.s;
    const ly = (wy - roomY(r, p)) / p.s;
    if (lx >= AREA.x && lx <= AREA.x + AREA.w && ly >= AREA.y && ly <= AREA.y + AREA.h + (HOVER_LIFT * r.hover) / p.s)
      return r;
  }
  return null;
}

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  const r = hit(e.clientX, e.clientY);
  const p = r?.spot;
  if (!r || !p) {
    press = null;
    return;
  }
  const [wx, wy] = toWorld(e.clientX, e.clientY);
  press = { key: r.key, grabX: (wx - p.x) / p.s, grabY: (wy - p.y) / p.s, x: e.clientX, y: e.clientY, moved: false };
  canvas.setPointerCapture(e.pointerId);
});

canvas.addEventListener('pointermove', (e) => {
  if (!press) return;
  const draggable = cam.key === null && view.zoomed === 0 && gridKeys.includes(press.key);
  if (!draggable) return;
  if (!press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) < DRAG_START_PX) return;
  if (!press.moved) {
    press.moved = true;
    orderDirty = true;
  }
  press.x = e.clientX;
  press.y = e.clientY;
  const [wx, wy] = toWorld(e.clientX, e.clientY);
  let best = 0;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const [i, key] of gridKeys.entries()) {
    const t = targets.get(key);
    if (!t) continue;
    const d = Math.hypot(wx - t.x, wy - (t.y + ROOM.cy * t.s));
    if (d < bestDist) [best, bestDist] = [i, d];
  }
  const next = moveTo(order, gridKeys, press.key, best);
  if (next.some((k, i) => k !== order[i])) {
    order = next;
    layoutDirty = true;
  }
});

canvas.addEventListener('pointerup', (e) => {
  if (e.button !== 0) return;
  const was = press;
  press = null;
  if (was?.moved) {
    orderDirty = true;
    if (!demo) saveOrder(order);
    return;
  }
  const r = hit(e.clientX, e.clientY);
  if (r?.spot && r.key === cam.key && progress(cam, frameNow) === 1 && was?.key === r.key) {
    if (hitsCat(r, roomPoint(r, r.spot, e.clientX, e.clientY), frameNow)) r.catAt = frameNow;
  }
  const key = r?.key ?? null;
  if (key !== cam.key) focus(cam.key === null ? key : null);
});

canvas.addEventListener('pointercancel', () => {
  if (press?.moved) orderDirty = true;
  press = null;
  pointer = null;
});

const WHEEL_THRESHOLD = 48;
const WHEEL_COOLDOWN_MS = 500;
const WHEEL_GAP_MS = 140;
let wheelAt = -Infinity;
let wheelUnlockAt = -Infinity;
let wheelLocked = false;
let wheelKey: string | null = null;
let wheelAmount = 0;

addEventListener(
  'wheel',
  (e) => {
    if (e.target instanceof Element && e.target.closest('#panel, #settings')) return;
    const point = scenePointer(e);
    if (cam.key === null && !point) return;
    if (e.ctrlKey) e.preventDefault();
    const now = performance.now();
    const quiet = now - wheelAt > WHEEL_GAP_MS;
    wheelAt = now;
    if (wheelLocked && (!quiet || now < wheelUnlockAt)) return;
    wheelLocked = false;
    const mode = e.deltaMode;
    const delta =
      e.deltaY * (mode === WheelEvent.DOM_DELTA_LINE ? 16 : mode === WheelEvent.DOM_DELTA_PAGE ? height : 1);
    const zoomIn = cam.key === null;
    const r = zoomIn && point ? hit(point.x, point.y, point.sign) : null;
    const key = r?.key ?? null;
    if (quiet || key !== wheelKey) wheelAmount = 0;
    wheelKey = key;
    if ((zoomIn && (!r || delta >= 0)) || (!zoomIn && delta <= 0)) {
      wheelAmount = 0;
      return;
    }
    e.preventDefault();
    wheelAmount += Math.abs(delta);
    if (wheelAmount < WHEEL_THRESHOLD) return;
    wheelAmount = 0;
    wheelUnlockAt = now + WHEEL_COOLDOWN_MS;
    wheelLocked = true;
    focus(key);
  },
  { passive: false },
);

function navigate(step: -1 | 1): boolean {
  if (cam.key === null || navigationKeys.length < 2) return false;
  const i = navigationKeys.indexOf(cam.key);
  const next = navigationKeys[(i + step + navigationKeys.length) % navigationKeys.length];
  if (i < 0 || !next) return false;
  focus(next);
  return true;
}

addEventListener('keydown', (e) => {
  if (e.key === ',') {
    settings.toggle();
    return;
  }
  if (e.key === 'Escape') {
    if (settings.open) settings.toggle(false);
    else focus(null);
    return;
  }
  if (e.target instanceof Element && e.target.closest('#settings')) return;
  if ((e.key === 'ArrowRight' || e.key === 'ArrowDown') && navigate(1)) e.preventDefault();
  if ((e.key === 'ArrowLeft' || e.key === 'ArrowUp') && navigate(-1)) e.preventDefault();
});

// The sign sits above the walls, the info line under the rock.
const SIGN_TOP = -WH - 62;
const LINE_TOP = 372;
// Cached layers are redrawn when the hour crosses a quarter.
const CACHE_STEPS_PER_HOUR = 4;
// Brightness of the other islands while a room is zoomed.
const DIM = 0.35;
const FRAME_TOLERANCE_MS = 0.1;

let last = performance.now();
let hudAt = 0;
let frameRequest: number;

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    cancelAnimationFrame(frameRequest);
  } else {
    last = performance.now();
    renderAt = undefined;
    frameRequest = requestAnimationFrame(frame);
  }
});

function hasFadingRooms(): boolean {
  for (const r of rooms.values()) if (r.gone !== null) return true;
  return false;
}

function frame(timestamp: number): void {
  const now = perfTime(timestamp);
  if (document.hidden) return;
  frameRequest = requestAnimationFrame(frame);
  const level = quality.value;
  const { frameInterval } = QUALITY[level];
  if (frameInterval > 0) {
    renderAt ??= now;
    const elapsed = now + FRAME_TOLERANCE_MS - renderAt;
    if (elapsed < 0) return;
    renderAt += (Math.floor(elapsed / frameInterval) + 1) * frameInterval;
  }
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  frameNow = now;
  const t = now / 1000;
  const wall = wallTime();
  const clock = new Date(wall);
  const hour = clock.getHours() + clock.getMinutes() / 60;
  const step = Math.floor(hour * CACHE_STEPS_PER_HOUR);
  const sky = skyAt(hour);
  light.night = sky.night;

  if (demo) {
    if (demo.tick(wall)) {
      restoreActive(dismissed, demo.offices);
      housesDirty = true;
      refreshHud();
    }
  }
  audio.update(offices(), sound.value === 'on');
  if (housesDirty) {
    const list = offices();
    const byProject = grouping.value === 'project';
    restoreActive(dismissed, list);
    houses = groupHouses(
      list.filter((o) => !dismissed.has(o.key)),
      byProject,
    );
    settings.showDismissed(
      groupHouses(
        list.filter((o) => dismissed.has(o.key)),
        byProject,
      ).length,
    );
    housesDirty = false;
    syncRooms(rooms, houses, now, level);
    layoutDirty = true;
  } else if (hasFadingRooms()) {
    const prevSize = rooms.size;
    syncRooms(rooms, houses, now, level);
    if (rooms.size !== prevSize) layoutDirty = true;
  }
  for (const r of rooms.values()) {
    const resting = isResting(r);
    updateRoom(r, dt, now, wall, level);
    if (isResting(r) !== resting) layoutDirty = true;
  }
  const zoomed = cam.key ? rooms.get(cam.key) : undefined;
  if (cam.key && (!zoomed || zoomed.gone !== null)) focus(null);
  if (layoutDirty) {
    layOut();
    const area = { x: 0, y: HEADER, w: width - panelWidth - 24, h: height - HEADER };
    setDestination(cam, cam.key === null ? undefined : targets.get(cam.key), area, view, now);
  }
  glide(dt);
  view = viewAt(cam, now);
  const e = progress(cam, now);
  const gliding = (cam.key !== null || cam.fromKey !== null) && e < 1;
  const overview = view.zoomed === 0 && cam.key === null;
  const pointed = !press && pointer ? hit(pointer.x, pointer.y, pointer.sign) : null;
  const hovered = overview ? pointed : null;
  let cat = false;
  let activity: VisualActivity | null = null;
  if (pointer && pointed?.spot && pointed.key === cam.key && !gliding) {
    const local = roomPoint(pointed, pointed.spot, pointer.x, pointer.y);
    activity = residentAt(pointed, local);
    cat = hitsCat(pointed, local, now);
  }
  const cursor = press?.moved
    ? 'grabbing'
    : hovered || cat
      ? 'pointer'
      : pointer && cam.key && !pointed && !press
        ? 'zoom-out'
        : '';
  if (canvas.style.cursor !== cursor) canvas.style.cursor = cursor;
  if (activity && pointer) {
    const margin = Math.min(110, width / 2);
    hud.showActivity({
      text: describe(activity),
      x: clamp(pointer.x, margin, width - margin),
      y: pointer.y < height - 52 ? pointer.y + 16 : pointer.y - 44,
    });
  } else hud.showActivity(null);
  const f: Frame = {
    quality: level,
    t,
    dt,
    now,
    wall,
    clock,
    sky,
    cacheSky: skyAt(step / CACHE_STEPS_PER_HOUR),
    cacheKey: String(step),
    gliding,
  };

  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawSky(g, t, width, height, sky, level);

  const placements: Placement[] = [];
  const hoverEase = 1 - Math.exp(-14 * dt);
  for (const r of drawOrder()) {
    const p = r.spot;
    if (!p) continue;
    const isHovered = r === hovered;
    const hoverTarget = isHovered ? 1 : 0;
    const hover = lerp(r.hover, hoverTarget, hoverEase);
    r.hover = Math.abs(hover - hoverTarget) < 0.005 ? hoverTarget : hover;
    const lit =
      r.key === cam.key || (cam.key === null && r.key === cam.fromKey) ? 1 : r.key === cam.fromKey ? 1 - e : 0;
    const alpha = roomAlpha(r, now) * (1 - view.zoomed * (1 - DIM) * (1 - lit));
    const s = p.s * view.z;
    const x = p.x * view.z + view.x;
    const y = roomY(r, p) * view.z + view.y;
    const inside = x + 210 * s > 0 && x - 210 * s < width && y + 380 * s > 0 && y + SIGN_TOP * s < height;
    if (!inside || alpha <= 0) continue;
    stepOfficeParticles(r, f);
    g.save();
    g.globalAlpha = alpha;
    g.translate(x, y);
    g.scale(s, s);
    const state = roomActivity(r);
    const lanternPointer: Pt | null =
      sky.night > 0 && pointer && Math.abs(pointer.x - x) <= 235 * s && Math.abs(pointer.y - y) <= 190 * s
        ? [(pointer.x - x) / s, (pointer.y - y) / s]
        : null;
    drawOffice(g, r, f, s * dpr, state, lanternPointer);
    g.restore();
    const small = rowSet.has(r.key);
    const { status } = state;
    const quiet = status.kind === 'idle' || status.kind === 'leave';
    placements.push({
      office: r.office,
      x,
      y,
      s,
      alpha: alpha * clamp(1 - 2 * view.zoomed, 0, 1),
      hover: r.hover,
      hovered: isHovered,
      interactive: overview && !press?.moved && r.gone === null,
      resting: overview && isResting(r),
      line: small ? null : { words: describe(status), detail: quiet ? '' : status.detail },
    });
  }
  hud.place(placements, { top: SIGN_TOP, bottom: LINE_TOP });
  if (now - hudAt > 1000) {
    hudAt = now;
    refreshHud();
  }
}

if (new URLSearchParams(location.search).has('demo')) startDemo();
connect();
refreshHud();
frameRequest = requestAnimationFrame(frame);
