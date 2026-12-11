import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { z } from 'zod';
import { isRegistered } from '../server/plugin.ts';

const SPEC_EVENTS = [
  'SessionStart',
  'SessionEnd',
  'UserPromptSubmit',
  'PreToolUse',
  'PostToolUse',
  'PostToolUseFailure',
  'PermissionRequest',
  'Notification',
  'Stop',
  'StopFailure',
  'Interrupt',
  'SubagentStart',
  'SubagentStop',
  'PreCompact',
  'PostCompact',
  'PostModelSwitch',
];

const CURL_HOOK = {
  type: 'command',
  command: 'curl',
  args: ['-s', '-m', '2', '--data-binary', '@-', '-H', 'Content-Type: application/json', 'http://127.0.0.1:47321/hook'],
  async: true,
};

test('hooks.json posts every spec event through the async exec-form curl hook', async () => {
  const file = path.join(import.meta.dirname, '../plugin/hooks/hooks.json');
  const groups = z.array(z.object({ matcher: z.string().optional(), hooks: z.array(z.unknown()) }));
  const { hooks } = z.object({ hooks: z.record(z.string(), groups) }).parse(JSON.parse(await readFile(file, 'utf8')));
  assert.deepEqual(Object.keys(hooks).sort(), [...SPEC_EVENTS].sort());
  for (const groups of Object.values(hooks)) {
    assert.equal(groups.length, 1);
    assert.deepEqual(groups[0]?.hooks, [CURL_HOOK]);
  }
  for (const event of ['PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'PermissionRequest']) {
    assert.equal(hooks[event]?.[0]?.matcher, '*');
  }
});

test('isRegistered needs the enabled plugin and this repo as marketplace path', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'agentovo-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const settingsPath = path.join(dir, 'settings.json');
  const settings = (root: string, enabled: boolean) => ({
    enabledPlugins: { 'agentovo@agentovo': enabled },
    extraKnownMarketplaces: { agentovo: { source: { source: 'directory', path: root } } },
  });

  assert.equal(await isRegistered(settingsPath, '/repo'), false);
  await writeFile(settingsPath, JSON.stringify(settings('/repo', true)));
  assert.equal(await isRegistered(settingsPath, '/repo'), true);
  assert.equal(await isRegistered(settingsPath, '/elsewhere'), false);
  await writeFile(settingsPath, JSON.stringify(settings('/repo', false)));
  assert.equal(await isRegistered(settingsPath, '/repo'), false);
});
