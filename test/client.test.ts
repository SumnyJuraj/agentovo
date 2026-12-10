import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ISLAND, layout } from '../client/layout.ts';
import { parseModel } from '../client/model.ts';
import { clearance, helperPlaces, helperSize, stationFor } from '../client/stations.ts';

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

test('layout fits every island inside the window', () => {
  for (const [w, h] of [
    [1440, 900],
    [800, 1200],
    [390, 700],
  ] as const) {
    for (const n of [1, 4, 8]) {
      const cells = layout(n, w, h);
      assert.equal(cells.length, n);
      for (const { x, y, s } of cells) {
        const left = x - (ISLAND.w / 2) * s;
        const top = y + ISLAND.top * s;
        assert.ok(left >= 0 && left + ISLAND.w * s <= w, `n=${n} ${w}x${h}: x out of window`);
        assert.ok(top >= 0 && top + ISLAND.h * s <= h, `n=${n} ${w}x${h}: y out of window`);
      }
    }
  }
});

test('helpers never stand on the main character or on each other', () => {
  const coding = stationFor({ kind: 'coding', variant: '' });
  const main = { x: coding.x, y: coding.y, size: 1.28 };
  const size = helperSize(4);
  const place = helperPlaces(main, size);
  const spots = [coding, coding, coding, stationFor({ kind: 'thinking', variant: '' })]
    .map(place)
    .map((p) => ({ ...p, size }));
  assert.deepEqual(spots[0], { x: coding.side[0], y: coding.side[1], face: coding.face, sit: 0, size });
  for (const [i, a] of spots.entries()) {
    assert.ok(clearance(a, main) >= 1, `helper ${i} on the main character`);
    for (const b of spots.slice(i + 1)) assert.ok(clearance(a, b) >= 1, `helper ${i} on another helper`);
  }
});
