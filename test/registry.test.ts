import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { gitProject } from '../server/project.ts';
import { nearestAncestors, watchRegistry } from '../server/registry.ts';
import type { RegistrySession } from '../server/village.ts';

const configDir = await fs.mkdtemp(path.join(os.tmpdir(), 'agentovo-registry-'));
process.env.CLAUDE_CONFIG_DIR = configDir;
after(() => fs.rm(configDir, { recursive: true, force: true }));

test('registry reads valid files of live processes and skips the rest', async (t) => {
  const sessionsDir = path.join(configDir, 'sessions');
  await fs.mkdir(sessionsDir);
  const live = {
    pid: process.pid,
    sessionId: 'live',
    cwd: '/tmp/garden',
    startedAt: 1000,
    entrypoint: 'claude-desktop',
    name: 'Garden plan',
    nameSource: 'derived',
    status: 'busy',
  };
  await fs.writeFile(path.join(sessionsDir, `${process.pid}.json`), JSON.stringify(live));
  await fs.writeFile(path.join(sessionsDir, `${process.pid}.abc123.key`), 'secret');
  await fs.writeFile(path.join(sessionsDir, '12.json'), '{"pid":12,');

  let seen = new Map<string, RegistrySession>();
  const ended: number[] = [];
  const registry = watchRegistry(
    (sessions) => {
      seen = sessions;
    },
    (pid) => ended.push(pid),
  );
  t.after(() => registry.close());
  const found = await registry.lookup('live');
  const expected = {
    pid: process.pid,
    parentPid: undefined,
    name: '',
    desktop: true,
    status: 'busy',
    cwd: '/tmp/garden',
  };
  assert.deepEqual([...seen.keys()], ['live']);
  assert.deepEqual(found, { ...expected, startedAt: 1000 });
  await fs.unlink(path.join(sessionsDir, `${process.pid}.json`));
  assert.equal(await registry.lookup('unknown'), undefined);
  assert.deepEqual(ended, [process.pid]);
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

test('linked worktrees use the main project folder and broken git pointers use their own folder', async () => {
  const main = path.join(configDir, 'main');
  const tree = path.join(configDir, 'worktree');
  const metadata = path.join(main, '.git', 'worktrees', 'worktree');
  const child = path.join(tree, 'src');
  await fs.mkdir(metadata, { recursive: true });
  await fs.mkdir(child, { recursive: true });
  await fs.writeFile(path.join(tree, '.git'), `gitdir: ${metadata}\n`);
  await fs.writeFile(path.join(metadata, 'commondir'), '../..\n');
  assert.equal(gitProject(child), main);
  const broken = path.join(configDir, 'broken');
  await fs.mkdir(broken);
  await fs.writeFile(path.join(broken, '.git'), 'gitdir: missing\n');
  assert.equal(gitProject(broken), broken);
});
