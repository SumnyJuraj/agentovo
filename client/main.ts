import { type Office, villageSchema } from '../shared/village.ts';
import { aim, createCamera, OVERVIEW, progress, type View, viewAt } from './camera.ts';
import { createDemo } from './demo.ts';
import { byId, context2d } from './dom.ts';
import { groupHouses, type House, waitingResidents } from './houses.ts';
import { createHud, type Placement } from './hud.ts';
import { grid, HEADER, ROOM, row, type Spot, villageBox } from './layout.ts';
import { arrange, loadOrder, moveTo, saveOrder } from './order.ts';
import { QUALITY } from './quality.ts';
import { isResting, type Room, roomActivity, roomAlpha, syncRooms, updateRoom } from './rooms.ts';
import { light } from './scene/color.ts';
import { setEssentialGlowsOnly } from './scene/glow.ts';
import { M, N, P, WH } from './scene/iso.ts';
import { clamp, ease, lerp } from './scene/math.ts';
import { AREA, drawOffice, type Frame, stepOfficeParticles } from './scene/office.ts';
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

const cam = createCamera();
let view: View = OVERVIEW;
let frameNow = perfTime(performance.now());

let order = loadOrder();

const hud = createHud(startDemo, navigate);
const settings = createSettings();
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

// Glides the camera into the room of `key`, or out to the village for null.
function focus(key: string | null): void {
  const prev = cam.key;
  aim(cam, key, view, frameNow);
  if (cam.key !== prev) {
    layoutDirty = true;
    orderDirty = true;
  }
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
  // A hidden house stays while it is zoomed.
  const resting = mode === 'show' ? [] : sorted.filter((r) => isResting(r) && !(mode === 'hide' && r.key === cam.key));
  gridKeys = sorted.filter((r) => !resting.includes(r)).map((r) => r.key);
  rowKeys = mode === 'row' ? resting.map((r) => r.key) : [];
  navigationKeys = [...gridKeys, ...rowKeys].filter((key) => rooms.get(key)?.gone === null);
  hud.showNavigation(cam.key !== null && navigationKeys.length > 1);
  rowSet = new Set(rowKeys);
  hidden = new Set(mode === 'hide' ? resting.map((r) => r.key) : []);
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

function hit(x: number, y: number): Room | null {
  const [wx, wy] = toWorld(x, y);
  if (cam.key !== null) {
    const r = rooms.get(cam.key);
    const p = r?.spot;
    if (!r || !p) return null;
    g.save();
    g.resetTransform();
    const inside = g.isPointInPath(roomOutline, (wx - p.x) / p.s, (wy - p.y) / p.s - roomBob(r) - roomRise(r));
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
    const ly = (wy - p.y) / p.s;
    if (lx >= AREA.x && lx <= AREA.x + AREA.w && ly >= AREA.y && ly <= AREA.y + AREA.h) return r;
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
  if (!press) {
    const key = hit(e.clientX, e.clientY)?.key ?? null;
    canvas.style.cursor = cam.key ? (key === cam.key ? '' : 'zoom-out') : key ? 'pointer' : '';
    return;
  }
  const draggable = cam.key === null && view.zoomed === 0 && gridKeys.includes(press.key);
  if (!draggable) return;
  if (!press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) < DRAG_START_PX) return;
  if (!press.moved) {
    press.moved = true;
    orderDirty = true;
  }
  press.x = e.clientX;
  press.y = e.clientY;
  canvas.style.cursor = 'grabbing';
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
  canvas.style.cursor = '';
  if (was?.moved) {
    orderDirty = true;
    if (!demo) saveOrder(order);
    return;
  }
  const key = hit(e.clientX, e.clientY)?.key ?? null;
  if (key !== cam.key) focus(cam.key === null ? key : null);
});

canvas.addEventListener('pointercancel', () => {
  if (press?.moved) orderDirty = true;
  press = null;
});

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
      housesDirty = true;
      refreshHud();
    }
  }
  audio.update(offices(), sound.value === 'on');
  if (housesDirty) {
    houses = groupHouses(offices(), grouping.value === 'project');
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
  if (layoutDirty) layOut();
  glide(dt);
  const area = { x: 0, y: HEADER, w: width - panelWidth - 24, h: height - HEADER };
  view = viewAt(cam, now, (key) => rooms.get(key)?.spot ?? undefined, area);
  const e = progress(cam, now);
  const gliding = (cam.key !== null || cam.fromKey !== null) && e < 1;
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
  for (const r of drawOrder()) {
    const p = r.spot;
    if (!p) continue;
    const lit =
      r.key === cam.key || (cam.key === null && r.key === cam.fromKey) ? 1 : r.key === cam.fromKey ? 1 - e : 0;
    const alpha = roomAlpha(r, now) * (1 - view.zoomed * (1 - DIM) * (1 - lit));
    const rise = roomRise(r);
    const bob = roomBob(r);
    const s = p.s * view.z;
    const x = p.x * view.z + view.x;
    const y = (p.y + bob * p.s) * view.z + view.y;
    const inside = x + 210 * s > 0 && x - 210 * s < width && y + 380 * s > 0 && y + SIGN_TOP * s < height;
    if (!inside || alpha <= 0) continue;
    stepOfficeParticles(r, f);
    g.save();
    g.globalAlpha = alpha;
    g.translate(x, y + rise * s);
    g.scale(s, s);
    const state = roomActivity(r);
    drawOffice(g, r, f, s * dpr, state);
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
