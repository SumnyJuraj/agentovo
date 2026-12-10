import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { RegistrySession } from '../server/village.ts';

const configDir = await fs.mkdtemp(path.join(os.tmpdir(), 'agentovo-registry-'));
process.env.CLAUDE_CONFIG_DIR = configDir;
const { watchRegistry } = await import('../server/registry.ts');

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

  const expected = { pid: process.pid, name: 'Garden plan', desktop: true, status: 'busy', cwd: '/tmp/garden' };
  assert.deepEqual([...seen.keys()], ['live']);
  assert.deepEqual(registry.lookup('live'), { ...expected, startedAt: 1000 });
  assert.equal(registry.lookup('unknown'), undefined);
});
