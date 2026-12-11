import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { startServer } from '../server/main.ts';
import { type Village, villageSchema } from '../shared/village.ts';

// An empty Claude config directory keeps this machine's running sessions out of the village.
const configDir = await fs.mkdtemp(path.join(os.tmpdir(), 'agentovo-server-'));
process.env.CLAUDE_CONFIG_DIR = configDir;
await fs.mkdir(path.join(configDir, 'sessions'));
const codexHome = await fs.mkdtemp(path.join(os.tmpdir(), 'agentovo-codex-'));
process.env.CODEX_HOME = codexHome;

let village: Awaited<ReturnType<typeof startServer>>;
let port: number;

before(async () => {
  village = await startServer({ port: 0 });
  port = Number(new URL(village.url).port);
});

after(async () => {
  await village?.close();
  await Promise.all([configDir, codexHome].map((dir) => fs.rm(dir, { recursive: true, force: true })));
});

function post(body: string, headers: Record<string, string>, route = '/hook'): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = http.request({ port, method: 'POST', path: route, headers }, (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    });
    req.on('error', reject);
    req.end(body);
  });
}

function readSnapshot(): Promise<Village> {
  return new Promise<Village>((resolve, reject) => {
    const req = http.get({ port, path: '/events', headers: { Host: `localhost:${port}` } }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => {
        text += chunk;
        const data = text.split('\n').find((line) => line.startsWith('data: '));
        if (data && text.includes('\n\n', text.indexOf(data))) {
          req.destroy();
          try {
            resolve(villageSchema.parse(JSON.parse(data.slice('data: '.length))));
          } catch (error) {
            reject(error);
          }
        }
      });
    });
    req.on('error', reject);
  });
}

test('POST /hook answers by host, content type and payload', async () => {
  const host = `127.0.0.1:${port}`;
  const json = 'application/json';
  const valid = JSON.stringify({ session_id: 's1', hook_event_name: 'Stop', cwd: '/tmp/demo' });
  const cases = [
    { body: valid, host, type: json, status: 204 },
    { body: '{"session_id":', host, type: json, status: 400 },
    { body: JSON.stringify({ hook_event_name: 'Stop' }), host, type: json, status: 400 },
    { body: valid, host, type: 'text/plain', status: 415 },
    { body: valid, host: 'evil.example:80', type: json, status: 403 },
  ];
  for (const { body, host, type, status } of cases) {
    assert.equal(await post(body, { Host: host, 'Content-Type': type }), status, `${type} ${host} ${body}`);
  }
});

test('Codex hooks keep their own session and turn tool calls into activities', async () => {
  const headers = { Host: `127.0.0.1:${port}`, 'Content-Type': 'application/json' };
  const send = (payload: Record<string, unknown>, route = '/hook?agent=codex') =>
    post(JSON.stringify({ session_id: 'codex-test', cwd: '/tmp/codex-garden', ...payload }), headers, route);
  const office = async () => (await readSnapshot()).offices.find((item) => item.key === 'codex:codex-test');

  assert.equal(await send({ hook_event_name: 'SessionStart' }, '/hook'), 204);
  await fs.writeFile(
    path.join(codexHome, 'session_index.jsonl'),
    JSON.stringify({ id: 'codex-test', thread_name: 'Garden tests' }),
  );
  const sessions = path.join(codexHome, 'sessions');
  await fs.mkdir(sessions);
  const transcript = path.join(sessions, 'rollout-test.jsonl');
  await fs.writeFile(
    transcript,
    JSON.stringify({ type: 'session_meta', payload: { id: 'codex-test', originator: 'Codex Desktop' } }),
  );
  assert.equal(await send({ hook_event_name: 'UserPromptSubmit', model: 'gpt-5.6', transcript_path: null }), 204);
  assert.equal(await send({ hook_event_name: 'SessionStart', model: 'gpt-5.6', transcript_path: transcript }), 204);
  assert.equal((await office())?.activity.kind, 'thinking');
  assert.equal(
    await send({
      hook_event_name: 'PreToolUse',
      tool_name: 'exec_command',
      tool_use_id: 'c1',
      tool_input: { command: 'npm test' },
    }),
    204,
  );
  const current = await office();
  assert.equal(current?.agent, 'codex');
  assert.equal(current.desktop, true);
  assert.equal(current.name, 'Garden tests');
  assert.equal(current.model, 'gpt-5.6');
  assert.equal(current.activity.variant, 'test');
  assert.equal(current.activity.detail, 'npm test');
  assert.equal((await readSnapshot()).offices.find((item) => item.key === 'codex-test')?.agent, 'claude');
  assert.equal(await send({ hook_event_name: 'SessionEnd' }), 204);
  assert.equal((await office())?.leaving, true);
});

test('Antigravity hooks fold invocations and keep helper tools inside the root office', async () => {
  const headers = { Host: `127.0.0.1:${port}`, 'Content-Type': 'application/json' };
  const send = (payload: Record<string, unknown>) =>
    post(
      JSON.stringify({ conversationId: 'agy-test', cwd: '/tmp/agy-garden', modelName: 'gemini', ...payload }),
      headers,
      '/hook?agent=agy',
    );
  const office = async () => (await readSnapshot()).offices.find((item) => item.key === 'agy:agy-test');

  assert.equal(await send({ hookEventName: 'SessionStart' }), 204);
  assert.equal(await send({ hookEventName: 'PreInvocation' }), 204);
  assert.equal(await send({ hookEventName: 'PreInvocation' }), 204);
  const helper = { conversationId: 'helper', rootConversationId: 'agy-test' };
  assert.equal(
    await send({
      ...helper,
      hookEventName: 'PreToolUse',
      toolCall: { id: 'a1', name: 'view_file', args: { AbsolutePath: '/tmp/garden.png' } },
    }),
    204,
  );
  const current = await office();
  assert.equal(current?.agent, 'agy');
  assert.equal(current.model, 'gemini');
  assert.equal(current.history.filter((entry) => entry.variant === 'prompt').length, 1);
  assert.equal(current.activity.kind, 'thinking');
  assert.equal(current.helpers[0]?.activity.kind, 'reading');
  assert.equal(current.helpers[0]?.activity.detail, 'garden.png');
  assert.equal(await send({ ...helper, hookEventName: 'Stop' }), 204);
  assert.deepEqual((await office())?.helpers, []);
  assert.equal(await send({ hookEventName: 'Stop', terminationReason: 'USER_CANCELED' }), 204);
  assert.equal((await office())?.activity.kind, 'idle');
});

test('GET /events sends a snapshot with the office of a posted SessionStart', async () => {
  const start = { session_id: 's2', hook_event_name: 'SessionStart', cwd: '/tmp/garden', source: 'startup' };
  const headers = { Host: `127.0.0.1:${port}`, 'Content-Type': 'application/json' };
  assert.equal(await post(JSON.stringify(start), headers), 204);

  const snapshot = await readSnapshot();
  assert.ok(snapshot.offices.some((office) => office.cwd === '/tmp/garden'));
});

test('an office takes model and effort from the newest of its transcript and its hooks', async () => {
  const transcript = path.join(configDir, 's3.jsonl');
  const answer = (model: string, at: number, effort?: string) =>
    `${JSON.stringify({ type: 'assistant', timestamp: new Date(at).toISOString(), effort, message: { model } })}\n`;
  await fs.writeFile(transcript, answer('claude-opus-5-5', Date.now() - 1000, 'high'));
  const headers = { Host: `127.0.0.1:${port}`, 'Content-Type': 'application/json' };
  const event = { session_id: 's3', cwd: '/tmp/orchard', transcript_path: transcript };
  const office = async () => (await readSnapshot()).offices.find((item) => item.cwd === '/tmp/orchard');

  assert.equal(await post(JSON.stringify({ ...event, hook_event_name: 'UserPromptSubmit' }), headers), 204);
  assert.deepEqual([(await office())?.model, (await office())?.effort], ['claude-opus-5-5', 'high']);

  const toSonnet = { ...event, hook_event_name: 'PostModelSwitch', to_model: 'claude-sonnet-5-5' };
  assert.equal(await post(JSON.stringify(toSonnet), headers), 204);
  assert.equal((await office())?.model, 'claude-sonnet-5-5');

  await fs.appendFile(transcript, answer('claude-haiku-4-5-20251001', Date.now() + 1000));
  assert.equal(await post(JSON.stringify({ ...event, hook_event_name: 'Stop' }), headers), 204);
  assert.deepEqual([(await office())?.model, (await office())?.effort], ['claude-haiku-4-5-20251001', null]);
});

test('a session without hooks shows its tools and subagents from its registry entry and transcripts', async () => {
  const cwd = '/tmp/meadow';
  const sessionId = 's4';
  const folder = path.join(configDir, 'projects', '-tmp-meadow');
  const transcript = path.join(folder, `${sessionId}.jsonl`);
  const subagents = path.join(folder, sessionId, 'subagents');
  const registry = path.join(configDir, 'sessions', `${process.pid}.json`);
  const line = (fields: Record<string, unknown>) =>
    `${JSON.stringify({ timestamp: new Date().toISOString(), ...fields })}\n`;
  const meta = (finished: boolean) => JSON.stringify({ agentType: 'Explore', finished });
  const office = async () => (await readSnapshot()).offices.find((item) => item.cwd === cwd);
  // The file watchers deliver changes in their own time.
  async function settle(check: (current: Awaited<ReturnType<typeof office>>) => boolean): Promise<void> {
    for (let tries = 0; tries < 60 && !check(await office()); tries++) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.ok(check(await office()));
  }

  await fs.mkdir(subagents, { recursive: true });
  await fs.writeFile(
    transcript,
    line({ type: 'user', message: { content: 'Plant the beds' } }) +
      line({
        type: 'assistant',
        message: {
          model: 'claude-opus-5-5',
          content: [{ type: 'tool_use', id: 'm1', name: 'Edit', input: { file_path: '/tmp/meadow/bed.ts' } }],
        },
      }),
  );
  const entry = { pid: process.pid, sessionId, cwd, startedAt: Date.now(), status: 'busy' };
  await fs.writeFile(registry, JSON.stringify(entry));
  await settle((current) => current?.activity.kind === 'coding' && current.model === 'claude-opus-5-5');

  await fs.writeFile(path.join(subagents, 'agent-x1.meta.json'), meta(false));
  await fs.writeFile(
    path.join(subagents, 'agent-x1.jsonl'),
    line({
      type: 'assistant',
      isSidechain: true,
      message: { content: [{ type: 'tool_use', id: 'x1', name: 'Grep', input: { pattern: 'seeds' } }] },
    }),
  );
  await settle((current) => current?.helpers[0]?.activity.kind === 'searching' && current.tools === 2);

  await fs.writeFile(path.join(subagents, 'agent-x1.meta.json'), meta(true));
  await fs.appendFile(
    transcript,
    line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'm1' }] } }) +
      line({ type: 'system', subtype: 'stop_hook_summary' }),
  );
  await settle((current) => current?.helpers.length === 0 && current.activity.variant === 'done');
  assert.equal((await office())?.tools, 2);
  await fs.rm(registry);
});
