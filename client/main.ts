import type { Office, Village } from '../shared/village.ts';
import { createDemo, tickDemo } from './demo.ts';
import { type Connection, createHud, type Placement } from './hud.ts';
import { layout } from './layout.ts';
import { type Room, roomAlpha, syncRooms, updateRoom } from './rooms.ts';
import { light } from './scene/color.ts';
import { WH } from './scene/iso.ts';
import { clamp, ease } from './scene/math.ts';
import { drawOffice, type Frame } from './scene/office.ts';
import { drawSky, skyAt } from './scene/sky.ts';

function sceneCanvas(): HTMLCanvasElement {
  const c = document.getElementById('scene');
  if (!(c instanceof HTMLCanvasElement)) throw new Error('#scene canvas missing in index.html');
  return c;
}

const canvas = sceneCanvas();
const ctx = canvas.getContext('2d');
if (!ctx) throw new Error('2d context unavailable');
const g = ctx;

let width = 0;
let height = 0;
let dpr = 1;
function resize(): void {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  width = innerWidth;
  height = innerHeight;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
}
addEventListener('resize', resize);
resize();

const rooms = new Map<string, Room>();
let serverOffices: Office[] = [];
let demo: Office[] | null = null;
let focusKey: string | null = null;
const offices = (): Office[] => demo ?? serverOffices;

const hud = createHud(startDemo);

function startDemo(): void {
  demo = createDemo(Date.now());
  refreshHud();
}

function refreshHud(): void {
  const list = offices();
  hud.update(list, list.find((o) => o.key === focusKey) ?? null, Date.now());
}

// Some browsers, such as Safari on iOS outside a home-screen app, have no Notification API.
const canNotify = 'Notification' in window;

// A notification when an agent starts to wait while the tab is hidden; one per waiting spell.
const notified = new Map<string, number>();
function notify(list: Office[]): void {
  for (const o of list) {
    if (o.activity.kind !== 'asking' || o.leaving) continue;
    if (notified.get(o.key) === o.activity.since) continue;
    notified.set(o.key, o.activity.since);
    if (canNotify && document.hidden && Notification.permission === 'granted')
      new Notification(`${o.name} needs you`, { tag: o.key });
  }
  for (const key of notified.keys()) if (!list.some((o) => o.key === key)) notified.delete(key);
}
addEventListener(
  'click',
  () => {
    if (canNotify && Notification.permission === 'default') void Notification.requestPermission();
  },
  { once: true },
);

function connect(): void {
  const setConnection = (c: Connection) => hud.setConnection(c);
  setConnection('connecting');
  const events = new EventSource('/events');
  events.onopen = () => setConnection('open');
  events.onerror = () => setConnection(events.readyState === EventSource.CLOSED ? 'closed' : 'connecting');
  events.onmessage = (e: MessageEvent<string>) => {
    const village: Village = JSON.parse(e.data);
    serverOffices = village.offices;
    notify(serverOffices);
    refreshHud();
  };
}

function toggleFocus(key: string): void {
  focusKey = focusKey === key ? null : key;
  refreshHud();
}

let cells: { key: string; cell: [number, number, number, number] }[] = [];
canvas.addEventListener('click', (e) => {
  const hit = cells.find(
    ({ cell: [x, y, w, h] }) => e.clientX >= x && e.clientX <= x + w && e.clientY >= y && e.clientY <= y + h,
  );
  if (hit) toggleFocus(hit.key);
});
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  focusKey = null;
  hud.toggleLegend(false);
  refreshHud();
});

// The sign sits above the walls, the detail line under the rock.
const SIGN_TOP = -WH - 62;
const DETAIL_TOP = 372;
// Cached layers are redrawn when the hour crosses a quarter.
const CACHE_STEPS_PER_HOUR = 4;

let last = performance.now();
let hudAt = 0;

function frame(now: number): void {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const t = now / 1000;
  const wall = Date.now();
  const clock = new Date(wall);
  const hour = clock.getHours() + clock.getMinutes() / 60;
  const step = Math.floor(hour * CACHE_STEPS_PER_HOUR);
  const sky = skyAt(hour);
  light.night = sky.night;
  const f: Frame = {
    t,
    dt,
    now,
    wall,
    clock,
    sky,
    cacheSky: skyAt(step / CACHE_STEPS_PER_HOUR),
    cacheKey: String(step),
  };

  if (demo) {
    const next = tickDemo(demo, wall);
    if (next !== demo) {
      demo = next;
      refreshHud();
    }
  }
  syncRooms(rooms, offices(), now);

  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawSky(g, t, width, height, sky);

  const all = [...rooms.values()].sort((a, b) => a.office.startedAt - b.office.startedAt || (a.key < b.key ? -1 : 1));
  if (focusKey && !rooms.has(focusKey)) focusKey = null;
  const shown = focusKey ? all.filter((r) => r.key === focusKey) : all;
  const lay = layout(shown.length, width, height);
  const placements: Placement[] = [];
  cells = [];
  for (const r of all) updateRoom(r, dt, now, wall);
  for (const [i, r] of shown.entries()) {
    const c = lay[i];
    if (!c) continue;
    const alpha = roomAlpha(r, now);
    const rise = (1 - ease(clamp((now - r.born) / 900, 0, 1))) * 60;
    const bob = Math.sin(t * 0.6 + r.decor.phase) * 4;
    g.save();
    g.globalAlpha = alpha;
    g.translate(c.x, c.y + (bob + rise) * c.s);
    g.scale(c.s, c.s);
    drawOffice(g, r, f, c.s * dpr);
    g.restore();
    cells.push({ key: r.key, cell: c.cell });
    const quiet = r.act.kind === 'idle' || r.act.kind === 'leave';
    placements.push({
      office: r.office,
      x: c.x,
      y: c.y + bob * c.s,
      s: c.s,
      alpha,
      detail: quiet ? '' : r.office.activity.detail,
    });
  }
  hud.place(placements, { top: SIGN_TOP, bottom: DETAIL_TOP });
  if (now - hudAt > 1000) {
    hudAt = now;
    refreshHud();
  }
}

if (new URLSearchParams(location.search).has('demo')) startDemo();
connect();
refreshHud();
requestAnimationFrame(frame);
