import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groupHouses, waitingResidents } from '../client/houses.ts';
import { grid, ISLAND, row, type Spot, villageBox } from '../client/layout.ts';
import { parseModel } from '../client/model.ts';
import { arrange, moveTo } from '../client/order.ts';
import { isResting, type Room, roomActivity, syncRooms, updateRoom } from '../client/rooms.ts';
import { officeTier } from '../client/scene/character.ts';
import { crossfadeLoop } from '../client/sound.ts';
import { bodyAt, clearance, helperPlaces, helperSize, ownPlace, stationFor } from '../client/stations.ts';
import type { Activity, Office } from '../shared/village.ts';

test('model id gives the family and label of the look', () => {
  const cases: [string, string, string][] = [
    ['claude-haiku-4-5-20251001', 'haiku', 'Haiku 4.5'],
    ['claude-3-5-haiku-20241022', 'haiku', 'Haiku 3.5'],
    ['claude-sonnet-4-6', 'sonnet', 'Sonnet 4.6'],
    ['claude-opus-4-7[1m]', 'opus', 'Opus 4.7'],
    ['claude-fable-5-2', 'fable', 'Fable 5.2'],
    ['claude-mythos-1', 'mythos', 'Mythos 1'],
    ['us.anthropic.claude-opus-5-5-v1:0', 'opus', 'Opus 5.5'],
    ['gpt-5', 'sonnet', 'gpt-5'],
    ['', 'sonnet', ''],
  ];
  for (const [id, family, label] of cases) assert.deepEqual(parseModel(id), { family, label }, id);
});

test('grid and idle row fit every island inside the window without overlap', () => {
  const inside = (spots: Spot[], w: number, h: number, what: string) => {
    for (const { x, y, s } of spots) {
      const left = x - (ISLAND.w / 2) * s;
      const top = y + ISLAND.top * s;
      assert.ok(left >= 0 && left + ISLAND.w * s <= w, `${what}: x out of window`);
      assert.ok(top >= 0 && top + ISLAND.h * s <= h, `${what}: y out of window`);
    }
  };
  for (const [w, h] of [
    [1440, 900],
    [800, 1200],
    [390, 700],
  ] as const) {
    const box = villageBox(w, h);
    for (const n of [1, 4, 8]) {
      const spots = grid(n, box);
      assert.equal(spots.length, n);
      inside(spots, w, h, `grid n=${n} ${w}x${h}`);
      const tray = row(n, box);
      inside(tray.spots, w, h, `row n=${n} ${w}x${h}`);
      const above = grid(n, { ...box, h: tray.top - box.y });
      for (const { y, s } of above) assert.ok(y + (ISLAND.top + ISLAND.h) * s <= tray.top + 1e-9, 'grid over the row');
    }
  }
});

test('island order keeps known offices, puts new ones last and moves a dragged one', () => {
  const offices = [
    { key: 'b', startedAt: 2 },
    { key: 'new2', startedAt: 9 },
    { key: 'a', startedAt: 1 },
    { key: 'new1', startedAt: 5 },
  ];
  const order = arrange(['gone', 'b', 'a'], offices);
  assert.deepEqual(order, ['b', 'a', 'new1', 'new2']);
  assert.deepEqual(moveTo(order, ['b', 'new1', 'new2'], 'new2', 0), ['new2', 'a', 'b', 'new1']);
});

test('helpers never stand on the main character or on each other', () => {
  const coding = stationFor({ kind: 'coding', variant: '' });
  const main = bodyAt(ownPlace(coding), 1.28);
  const size = helperSize(4);
  const place = helperPlaces(main);
  const spots = [coding, coding, coding, stationFor({ kind: 'thinking', variant: '' })]
    .map((st) => place(st, size))
    .map((p) => ({ ...p, size }));
  assert.deepEqual(spots[0], { x: coding.side[0], y: coding.side[1], face: coding.face, seat: null, size });
  for (const [i, a] of spots.entries()) {
    assert.ok(clearance(a, main) >= 1, `helper ${i} on the main character`);
    for (const b of spots.slice(i + 1)) assert.ok(clearance(a, b) >= 1, `helper ${i} on another helper`);
  }
});

test('crossfadeLoop strips edge padding and wraps cleanly with no jump', () => {
  const sr = 1000;
  const total = sr * 10;
  const pad = Math.floor(sr * 0.05);
  const src = new Float32Array(total);
  for (let i = pad; i < total - pad; i++) src[i] = Math.sin((2 * Math.PI * 5 * i) / sr);
  const out = crossfadeLoop(src, sr);
  const last = out[out.length - 1] ?? 0;
  const first = out[0] ?? 0;
  assert.ok(out.length > sr * 7 && out.length < total);
  assert.ok(Math.abs(first - last) < 0.05, `wrap jump too large: ${Math.abs(first - last)}`);
  for (let i = 0; i < sr; i++) assert.ok(Math.abs(out[i] ?? 0) <= 1.5);
});

function activity(kind: Activity['kind'], variant = '', since = 1, detail = ''): Activity {
  return { kind, variant, detail, since };
}

function office(key: string, agent: Office['agent'], overrides: Partial<Office> = {}): Office {
  return {
    key,
    agent,
    name: key,
    cwd: '/repo',
    project: '/repo',
    desktop: false,
    startedAt: 1,
    model: '',
    effort: null,
    activity: activity('idle'),
    errorAt: 0,
    todos: [],
    helpers: [],
    history: [],
    leaving: false,
    tools: 0,
    ...overrides,
  };
}

test('a project room reflects partner and helper work while its lead sleeps', () => {
  const wall = 200_000;
  const lead = office('lead', 'claude', {
    helpers: [{ id: 'editor', type: 'Editor', agent: 'claude', activity: activity('idle'), errorAt: 0 }],
  });
  const partner = office('partner', 'codex', {
    startedAt: 2,
    activity: activity('terminal', 'install', wall, 'npm install'),
    todos: [{ text: 'Install package', status: 'in_progress' }],
    helpers: [
      { id: 'editor', type: 'Editor', agent: 'agy', activity: activity('coding'), errorAt: 0 },
      { id: 'reader', type: 'Reader', agent: 'agy', activity: activity('reading', 'docs'), errorAt: 0 },
      { id: 'wizard', type: 'Wizard', agent: 'agy', activity: activity('magic'), errorAt: 0 },
      { id: 'summoner', type: 'Summoner', agent: 'agy', activity: activity('summon'), errorAt: 0 },
      { id: 'waiter', type: 'Waiter', agent: 'agy', activity: activity('asking', 'permission', wall), errorAt: 0 },
    ],
  });
  const rooms = new Map<string, Room>();
  const houses = groupHouses([lead, partner], true);
  syncRooms(rooms, houses, 0, 'low');
  const r = rooms.get('project:/repo');
  assert.ok(r);
  updateRoom(r, 1, 1000, wall, 'low');
  const state = roomActivity(r);
  assert.equal(state.asleep, false);
  assert.equal(state.monitor?.activity.detail, 'npm install');
  assert.equal(state.status.kind, 'asking');
  assert.equal(r.helpers.size, 7);
  assert.ok(state.coffee && state.bookshelf && state.portal && state.summon && state.alert && state.install);
  assert.deepEqual(r.office.todos, partner.todos);
  assert.deepEqual(
    waitingResidents([lead, partner]).map(({ name }) => name),
    ['Waiter'],
  );
});

test('a project room tracks resident transitions and keeps its identity when the lead changes', () => {
  const wall = 200_000;
  const lead = office('lead', 'claude');
  const partner = office('partner', 'codex', { startedAt: 2, activity: activity('arrive') });
  const helper = {
    id: 'runner',
    type: 'Runner',
    agent: 'agy',
    activity: activity('idle'),
    errorAt: 0,
  } satisfies Office['helpers'][number];
  const rooms = new Map<string, Room>();
  syncRooms(rooms, groupHouses([lead, partner], true), 0, 'low');
  const r = rooms.get('project:/repo');
  assert.ok(r);
  updateRoom(r, 1, 1000, wall, 'low');
  assert.equal(isResting(r), true);
  assert.equal(roomActivity(r).status.variant, 'lounge');
  assert.equal(roomActivity(r).asleep, false);

  partner.activity = activity('idle', 'done', wall);
  partner.helpers = [helper];
  syncRooms(rooms, groupHouses([lead, partner], true), 1000, 'low');
  updateRoom(r, 1, 2000, wall, 'low');
  assert.equal(roomActivity(r).status.variant, 'celebrate');
  assert.equal(roomActivity(r).asleep, false);
  for (let i = 0; i < 10; i++) updateRoom(r, 1, 3000 + i * 1000, wall + 121_000, 'low');
  assert.equal(roomActivity(r).asleep, true);

  partner.activity = activity('thinking', 'prompt', wall + 1);
  helper.activity = activity('terminal', 'deploy', wall + 1);
  syncRooms(rooms, groupHouses([lead, partner], true), 14_000, 'low');
  assert.equal(r.dove?.at, 14_000);
  assert.equal(r.letter?.until, 18_500);
  assert.equal(r.flyer?.kind, 'rocket');

  const dove = r.dove;
  lead.leaving = true;
  syncRooms(rooms, groupHouses([lead, partner], true), 15_000, 'low');
  assert.equal(rooms.get(r.key), r);
  assert.deepEqual(r.tier, officeTier('codex', ''));
  assert.equal(r.dove, dove);
  assert.ok([...r.helpers.values()].every((s) => !s.partner));
});
