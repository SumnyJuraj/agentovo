import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type TranscriptLine, transcriptEvents } from '../server/transcript.ts';
import {
  applyEvent,
  applyRegistry,
  applyTranscript,
  createVillage,
  endProcess,
  type SessionInfo,
  snapshot,
  tick,
  type VillageState,
} from '../server/village.ts';
import { parseHookEvent } from '../shared/hook.ts';

const cwd = '/home/ana/garden';
// Outside git, a session folder is its own project.
const ownFolder = (folder: string) => folder;

function send(state: VillageState, now: number, event: Record<string, unknown>, info?: SessionInfo): void {
  applyEvent(state, parseHookEvent({ session_id: 's1', hook_event_name: 'Stop', cwd, ...event }), now, info);
}

function only(state: VillageState) {
  const { offices } = snapshot(state);
  assert.equal(offices.length, 1);
  return offices[0] ?? assert.fail();
}

const look = (state: VillageState) => {
  const { kind, variant } = only(state).activity;
  return `${kind}/${variant}`;
};

test('a turn goes arrive, thinking, coding, thinking after a quiet spell, idle', () => {
  const state = createVillage(ownFolder);
  send(state, 0, { hook_event_name: 'SessionStart', model: 'claude-opus-5-5', effort: { level: 'high' } });
  assert.equal(look(state), 'arrive/');
  send(state, 1000, { hook_event_name: 'UserPromptSubmit' });
  assert.equal(look(state), 'thinking/prompt');
  const edit = { tool_name: 'Edit', tool_use_id: 't1', tool_input: { file_path: '/home/ana/garden/bed.ts' } };
  send(state, 2000, { hook_event_name: 'PreToolUse', ...edit });
  assert.equal(look(state), 'coding/');
  send(state, 3000, { hook_event_name: 'PostToolUse', ...edit });
  tick(state, 6400);
  assert.equal(look(state), 'coding/');
  tick(state, 6600);
  assert.deepEqual(only(state).activity, { kind: 'thinking', variant: '', detail: '', since: 6500 });
  send(state, 8000, { hook_event_name: 'Stop' });

  const office = only(state);
  assert.equal(office.activity.kind, 'idle');
  assert.equal(office.name, 'garden');
  assert.equal(office.model, 'claude-opus-5-5');
  assert.equal(office.effort, 'high');
  assert.deepEqual(
    office.history.map((item) => item.kind),
    ['idle', 'coding', 'thinking', 'arrive'],
  );
});

test('a PostToolUse that arrives before its PreToolUse leaves the post state', () => {
  const state = createVillage(ownFolder);
  send(state, 0, { hook_event_name: 'UserPromptSubmit' });
  send(state, 100, { hook_event_name: 'PostToolUse', tool_name: 'Read', tool_use_id: 't1' });
  send(state, 120, { hook_event_name: 'PreToolUse', tool_name: 'Read', tool_use_id: 't1' });
  assert.equal(look(state), 'thinking/prompt');
});

test('/clear keeps the office, through the pid and through the folder', () => {
  const info: SessionInfo = { pid: 41, parentPid: undefined, name: '', desktop: true, status: 'busy' };
  const withPid = createVillage(ownFolder);
  send(withPid, 0, { hook_event_name: 'SessionStart', session_title: 'Plant beans' }, info);
  send(withPid, 1000, { hook_event_name: 'SessionEnd', reason: 'clear' }, info);
  send(withPid, 9000, { session_id: 's2', hook_event_name: 'SessionStart', source: 'clear' }, info);
  assert.equal(only(withPid).key, 's1');
  assert.equal(only(withPid).name, 'Plant beans');
  assert.equal(only(withPid).desktop, true);

  const withoutPid = createVillage(ownFolder);
  send(withoutPid, 0, { hook_event_name: 'SessionStart' });
  send(withoutPid, 1000, { hook_event_name: 'SessionEnd', reason: 'clear' });
  send(withoutPid, 1200, { session_id: 's2', hook_event_name: 'SessionStart', source: 'clear' });
  send(withoutPid, 1500, { session_id: 's2', hook_event_name: 'UserPromptSubmit' });
  assert.equal(only(withoutPid).key, 's1');
  assert.equal(only(withoutPid).leaving, false);
  assert.equal(look(withoutPid), 'thinking/prompt');
});

test('a helper lives on its own events, outlives Stop, leaves on SubagentStop and comes back', () => {
  const state = createVillage(ownFolder);
  const helperIds = () => only(state).helpers.map((helper) => helper.id);
  send(state, 0, { hook_event_name: 'PreToolUse', tool_name: 'Agent', tool_use_id: 'a1' });
  send(state, 100, { hook_event_name: 'SubagentStart', agent_id: 'h1', agent_type: 'Explore' });
  send(state, 200, { hook_event_name: 'PreToolUse', agent_id: 'h1', tool_name: 'Grep', tool_use_id: 't1' });
  assert.equal(look(state), 'summon/');
  assert.equal(only(state).helpers[0]?.activity.kind, 'searching');
  assert.equal(only(state).helpers[0]?.type, 'Explore');

  send(state, 300, { hook_event_name: 'Stop' });
  assert.equal(look(state), 'idle/done');
  assert.deepEqual(helperIds(), ['h1']);

  send(state, 400, { hook_event_name: 'SubagentStop', agent_id: 'h1' });
  send(state, 450, { hook_event_name: 'PostToolUse', agent_id: 'h1', tool_name: 'Grep', tool_use_id: 't1' });
  assert.deepEqual(helperIds(), []);
  send(state, 500, { hook_event_name: 'PreToolUse', agent_id: 'h1', tool_name: 'Read', tool_use_id: 't2' });
  assert.deepEqual(helperIds(), ['h1']);
  assert.equal(look(state), 'idle/done');
});

test('PermissionRequest asks until the person answers, Interrupt rests, StopFailure rests with an error', () => {
  const state = createVillage(ownFolder);
  const registry = (status: SessionInfo['status']) =>
    applyRegistry(
      state,
      new Map([['s1', { pid: 9, parentPid: undefined, name: '', desktop: false, status, cwd, startedAt: 0 }]]),
      0,
    );
  send(state, 0, {
    hook_event_name: 'PreToolUse',
    tool_name: 'Bash',
    tool_use_id: 't1',
    tool_input: { command: 'npm test' },
  });
  send(state, 0, { hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'npm test' } });
  registry('waiting');
  assert.equal(look(state), 'asking/permission');
  registry('busy');
  assert.equal(look(state), 'terminal/test');
  assert.equal(only(state).tools, 1);
  send(state, 100, { hook_event_name: 'Interrupt' });
  assert.equal(look(state), 'idle/');
  send(state, 200, { hook_event_name: 'StopFailure' });
  assert.equal(look(state), 'idle/error');
  assert.equal(only(state).errorAt, 200);
});

test('a process end makes its office leave, and the office goes after the fade', () => {
  const state = createVillage(ownFolder);
  const session = {
    pid: 77,
    parentPid: undefined,
    name: 'Desk app',
    desktop: true,
    status: 'idle',
    cwd,
    startedAt: 0,
  } as const;
  applyRegistry(state, new Map([['s1', session]]), 50);
  assert.equal(look(state), 'idle/');
  assert.equal(only(state).name, 'Desk app');
  endProcess(state, 77, 1000);
  assert.equal(only(state).leaving, true);
  assert.equal(look(state), 'leave/');
  tick(state, 7900);
  assert.equal(snapshot(state).offices.length, 1);
  tick(state, 8000);
  assert.equal(snapshot(state).offices.length, 0);
});

test('a session started inside another works in its office as a helper, and gets its own house when that one ends', () => {
  const state = createVillage(ownFolder);
  const session = (pid: number, parentPid: number | undefined, name: string) =>
    ({ pid, parentPid, name, desktop: false, status: 'idle', cwd, startedAt: pid }) as const;
  applyRegistry(
    state,
    new Map([
      ['s1', session(10, undefined, 'Orchestra')],
      ['s2', session(20, 10, 'Worker')],
      ['s3', session(30, 20, 'Sub-worker')],
    ]),
    0,
  );
  send(state, 100, { session_id: 's3', hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_use_id: 't1' });
  send(state, 200, { session_id: 's3', hook_event_name: 'SubagentStart', agent_id: 'h1', agent_type: 'Explore' });
  const helpers = only(state).helpers.map(({ id, type, activity }) => `${id} ${type} ${activity.kind}`);
  assert.equal(only(state).name, 'Orchestra');
  assert.deepEqual(helpers, ['s2 Worker idle', 's3 Sub-worker coding', 'h1 Explore thinking']);

  endProcess(state, 10, 300);
  const houses = snapshot(state).offices.map((office) => `${office.name} ${office.helpers.length}`);
  assert.deepEqual(houses, ['Orchestra 0', 'Worker 2']);
});

test('hooks and the transcript count a tool once; without hooks the registry shows the tool that waits', () => {
  const at = (seconds: number) => new Date(seconds * 1000).toISOString();
  const lines: TranscriptLine[] = [
    { type: 'user', timestamp: at(1), message: { content: [{ type: 'text', text: 'Run the tests' }] } },
    {
      type: 'assistant',
      timestamp: at(2),
      message: { content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'npm test' } }] },
    },
  ];
  const result: TranscriptLine = {
    type: 'user',
    timestamp: at(3),
    message: { content: [{ type: 'tool_result', tool_use_id: 't1' }] },
  };
  const registry = (state: VillageState, status: SessionInfo['status']) =>
    applyRegistry(
      state,
      new Map([['s1', { pid: 9, parentPid: undefined, name: '', desktop: false, status, cwd, startedAt: 0 }]]),
      3000,
    );

  const hooked = createVillage(ownFolder);
  registry(hooked, 'busy');
  send(hooked, 2000, { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_use_id: 't1', tool_input: {} });
  applyTranscript(hooked, 's1', transcriptEvents(lines, 's1'), 3000);
  send(hooked, 2500, { hook_event_name: 'PostToolUse', tool_use_id: 't1' });
  applyTranscript(hooked, 's1', transcriptEvents([result], 's1'), 3000);
  assert.equal(only(hooked).tools, 1);
  assert.deepEqual(
    only(hooked).history.map(({ kind }) => kind),
    ['terminal'],
  );

  const bare = createVillage(ownFolder);
  registry(bare, 'busy');
  applyTranscript(bare, 's1', transcriptEvents(lines, 's1'), 3000);
  assert.equal(look(bare), 'terminal/test');
  registry(bare, 'waiting');
  assert.equal(look(bare), 'asking/permission');
  registry(bare, 'busy');
  assert.equal(look(bare), 'terminal/test');
  assert.equal(only(bare).tools, 1);
});

test('the chalkboard follows TodoWrite and the Task tools from hooks and the transcript, not from helpers', () => {
  const state = createVillage(ownFolder);
  const todos = () => only(state).todos.map(({ text, status }) => `${text}:${status}`);
  send(state, 0, {
    hook_event_name: 'PreToolUse',
    tool_name: 'TodoWrite',
    tool_input: { todos: [{ content: 'Plan', status: 'in_progress' }] },
  });
  assert.deepEqual(todos(), ['Plan:in_progress']);

  const create = (id: string, subject: string) =>
    send(state, 1000, { hook_event_name: 'PostToolUse', tool_response: { task: { id, subject, description: '' } } });
  const update = (input: Record<string, unknown>, agent_id?: string) =>
    send(state, 1100, { hook_event_name: 'PreToolUse', tool_name: 'TaskUpdate', tool_input: input, agent_id });
  create('1', 'Dig');
  create('2', 'Sow');
  update({ taskId: '1', status: 'in_progress' });
  update({ taskId: '2', subject: 'Sow beans' });
  update({ taskId: '1', status: 'completed' }, 'helper');
  create('1', 'Dig');
  assert.deepEqual(todos(), ['Dig:in_progress', 'Sow beans:pending']);

  const at = new Date(2000).toISOString();
  const lines: TranscriptLine[] = [
    {
      type: 'user',
      timestamp: at,
      message: { content: [{ type: 'tool_result', tool_use_id: 't3' }] },
      toolUseResult: { task: { id: '3', subject: 'Water', status: 'pending' } },
    },
    {
      type: 'assistant',
      timestamp: at,
      message: {
        content: [{ type: 'tool_use', id: 't4', name: 'TaskUpdate', input: { taskId: '2', status: 'deleted' } }],
      },
    },
  ];
  applyTranscript(state, 's1', transcriptEvents(lines, 's1'), 2000);
  assert.deepEqual(todos(), ['Dig:in_progress', 'Water:pending']);
});
