import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { RegistrySession } from '../server/village.ts';

const configDir = await fs.mkdtemp(path.join(os.tmpdir(), 'agentovo-registry-'));
process.env.CLAUDE_CONFIG_DIR = configDir;
const { nearestAncestors, watchRegistry } = await import('../server/registry.ts');

test('registry reads valid files of live processes and skips the rest', async () => {
  const sessionsDir = path.join(configDir, 'sessions');
  await fs.mkdir(sessionsDir);
  const live = {
    pid: process.pid,
    sessionId: 'live',
    cwd: '/tmp/garden',
    startedAt: 1000,
    entrypoint: 'claude-desktop',
    name: 'Garden plan',
    status: 'busy',
  };
  await fs.writeFile(path.join(sessionsDir, `${process.pid}.json`), JSON.stringify(live));
  await fs.writeFile(path.join(sessionsDir, `${process.pid}.abc123.key`), 'secret');
  await fs.writeFile(path.join(sessionsDir, '12.json'), '{"pid":12,');

  let seen = new Map<string, RegistrySession>();
  const registry = watchRegistry(
    (sessions) => {
      seen = sessions;
    },
    () => {},
  );
  registry.close();

  const expected = {
    pid: process.pid,
    parentPid: undefined,
    name: 'Garden plan',
    desktop: true,
    status: 'busy',
    cwd: '/tmp/garden',
  };
  assert.deepEqual([...seen.keys()], ['live']);
  assert.deepEqual(registry.lookup('live'), { ...expected, startedAt: 1000 });
  assert.equal(registry.lookup('unknown'), undefined);
});

test('each tracked process finds the nearest tracked process above it', () => {
  // 0 is its own parent, as on Windows; 10 → shell 11 → 20 → script 21 → 30; 40 is outside the tree.
  const parents = new Map([
    [0, 0],
    [1, 0],
    [10, 1],
    [11, 10],
    [20, 11],
    [21, 20],
    [30, 21],
    [40, 1],
  ]);
  const nearest = nearestAncestors(parents, new Set([10, 20, 30, 40, 50]));
  assert.deepEqual(
    [...nearest],
    [
      [20, 10],
      [30, 20],
    ],
  );
});
