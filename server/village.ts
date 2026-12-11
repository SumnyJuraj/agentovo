import type { HookEvent } from '../shared/hook.ts';
import { baseName } from '../shared/path.ts';
import type { Activity, ActivityLook, Agent, Helper, Office, Todo, Village } from '../shared/village.ts';
import { toolActivity } from './activity.ts';
import type { Answer, TranscriptEvent } from './transcript.ts';

// `parentPid` is the nearest Claude Code process above this one in the process tree.
export type SessionInfo = {
  pid: number;
  parentPid: number | undefined;
  name: string;
  desktop: boolean;
  status: 'busy' | 'idle' | 'waiting';
};
export type RegistrySession = SessionInfo & { cwd: string; startedAt: number };

const quietThinkingMs = 3500;
const clearLinkMs = 5000;
const fadeMs = 7000;
const helperQuietMs = 30 * 60 * 1000;
const agyQuietMs = 30 * 60 * 1000;
const noPidQuietMs = 3 * 60 * 60 * 1000;
const toolIdsKept = 200;
const historySize = 4;
const todosShown = 7;

const askingNotifications = [
  'permission_prompt',
  'elicitation_dialog',
  'elicitation_url_dialog',
  'quota_auto_resume_stale',
];
// Tool pairing of one character: the running tool, the end of the last tool, which turns into thinking after a quiet
// spell, and the tool that waits for the person's permission, shown once the person allows it.
type Tooling = { activeTool: string | undefined; toolDoneAt: number | undefined; approval: Activity | undefined };
type HelperState = Helper & Tooling & { lastEvent: number };
type OfficeState = Omit<Office, 'helpers' | 'todos'> &
  Tooling & {
    helpers: HelperState[];
    // The chalkboard's list by task id, and the session whose Task tools wrote it, as task ids count from 1 in each
    // session. A `TodoWrite` list has no session.
    todos: Map<string, Todo>;
    taskSession: string | undefined;
    pid: number | undefined;
    parentPid: number | undefined;
    sessionIds: Set<string>;
    startedTools: string[];
    finishedTools: string[];
    lastEvent: number;
    hookSeen: boolean;
    turnOpen: boolean;
    title: string;
    registryName: string;
    clearedAt: number | undefined;
    status: SessionInfo['status'] | undefined;
    // When a hook last set the model or the effort; a transcript answer only counts when it is newer.
    modelAt: number;
    effortAt: number;
  };
type Actor = { activity: Activity; errorAt: number | null } & Tooling;

// `projectOf` gives the git project of a session folder (see `project.ts`).
export type VillageState = { offices: Map<string, OfficeState>; projectOf: (cwd: string) => string };

export function createVillage(projectOf: (cwd: string) => string): VillageState {
  return { offices: new Map(), projectOf };
}

export function applyEvent(
  state: VillageState,
  event: HookEvent,
  now: number,
  info: SessionInfo | undefined,
  agent: Agent = 'claude',
): void {
  let office = findOffice(state, event, info, now, agent);
  if (
    office?.leaving &&
    agent !== 'claude' &&
    !event.agent_id &&
    (event.hook_event_name === 'SessionStart' || event.hook_event_name === 'UserPromptSubmit')
  ) {
    office = undefined;
  }
  office ??= addOffice(state, agent, event.session_id, event.cwd ?? '', now);
  if (office.leaving) return;
  office.sessionIds.add(event.session_id);
  office.lastEvent = now;
  office.hookSeen = true;
  if (info) useInfo(office, info, now);
  if (event.model && (!event.agent_id || agent === 'claude')) setModel(office, event.model, now);
  if (event.effort?.level) {
    office.effort = event.effort.level;
    office.effortAt = now;
  }
  applyToOffice(office, event, now);
}

// Without hooks the transcript drives the office. With hooks it adds only tools, which pair with the hooks' tools by
// `tool_use_id`, and subagents; the hooks show turns sooner and permission prompts exactly.
export function applyTranscript(state: VillageState, sessionId: string, events: TranscriptEvent[], now: number): void {
  const office = findClaudeOffice(state, sessionId);
  if (!office || office.leaving) return;
  for (const { event, at } of events) {
    const name = event.hook_event_name;
    const tool = name === 'PreToolUse' || name === 'PostToolUse' || name === 'PostToolUseFailure';
    if (office.hookSeen && !event.agent_id && !tool) continue;
    // An interactive session writes two lines at the end of a turn.
    if (name === 'Stop' && office.activity.kind === 'idle' && office.activity.variant === 'done') continue;
    applyToOffice(office, event, at);
  }
  if (!office.hookSeen) showWaiting(office, now);
}

function applyToOffice(office: OfficeState, event: HookEvent, now: number): void {
  if (event.agent_id) {
    applyHelperEvent(office, event, event.agent_id, now);
    return;
  }
  followTodos(office, event);
  const before = office.activity;
  applyOfficeEvent(office, event, now);
  if (office.activity !== before) office.history = [office.activity, ...office.history].slice(0, historySize);
}

// The chalkboard follows every todo list and task change, also one whose tool event came out of order. Hooks and
// the transcript both report a task change, so each change sets a value and repeats harmlessly.
function followTodos(office: OfficeState, event: HookEvent): void {
  if (event.hook_event_name === 'PostToolUse' && event.tool_response?.task) {
    const { id, subject, status } = event.tool_response.task;
    const todos = sessionTodos(office, event.session_id);
    // A result that comes late keeps the status of a task the session updated since.
    if (!todos.has(id)) todos.set(id, { text: subject, status });
    return;
  }
  if (event.hook_event_name !== 'PreToolUse') return;
  const input = event.tool_input ?? {};
  if (event.tool_name === 'TodoWrite') {
    const todos = input.todos ?? [];
    office.todos = new Map(todos.map(({ content, status }, index) => [String(index), { text: content, status }]));
    office.taskSession = undefined;
  } else if (event.tool_name === 'TaskUpdate' && input.taskId) {
    const todos = sessionTodos(office, event.session_id);
    const todo = todos.get(input.taskId);
    if (!todo) return;
    if (input.status === 'deleted') todos.delete(input.taskId);
    else todos.set(input.taskId, { text: input.subject ?? todo.text, status: input.status ?? todo.status });
  }
}

function sessionTodos(office: OfficeState, sessionId: string): Map<string, Todo> {
  if (office.taskSession !== sessionId) {
    office.todos = new Map();
    office.taskSession = sessionId;
  }
  return office.todos;
}

function applyOfficeEvent(office: OfficeState, event: HookEvent, now: number): void {
  switch (event.hook_event_name) {
    case 'SessionStart':
      if (event.session_title) office.title = event.session_title;
      office.name = officeName(office);
      // A compaction also starts a session; `PostCompact` shows it.
      if (event.source !== 'compact' && (office.agent !== 'codex' || office.history.length === 0)) {
        setActivity(office, activity({ kind: 'arrive', variant: '' }, now));
      }
      break;
    case 'UserPromptSubmit':
      if (office.agent === 'agy' && office.turnOpen) break;
      office.turnOpen = true;
      setActivity(office, activity({ kind: 'thinking', variant: 'prompt' }, now));
      break;
    case 'Notification':
      // The prompt's notification comes seconds after `PermissionRequest` and keeps the waiting tool.
      if (askingNotifications.includes(event.notification_type ?? '')) {
        if (office.activity.variant !== 'permission')
          setActivity(office, activity({ kind: 'asking', variant: 'permission' }, now));
      } else if (event.notification_type === 'idle_prompt' && office.activity.kind !== 'idle') {
        setActivity(office, activity({ kind: 'idle', variant: '' }, now));
      }
      break;
    case 'Stop':
      office.turnOpen = false;
      office.activeTool = undefined;
      setActivity(office, activity({ kind: 'idle', variant: 'done' }, now));
      break;
    case 'Interrupt':
      office.turnOpen = false;
      office.activeTool = undefined;
      setActivity(office, activity({ kind: 'idle', variant: '' }, now));
      break;
    case 'StopFailure':
      office.turnOpen = false;
      office.activeTool = undefined;
      setActivity(office, activity({ kind: 'idle', variant: 'error' }, now));
      office.errorAt = now;
      break;
    case 'PostModelSwitch':
      if (event.to_model) setModel(office, event.to_model, now);
      break;
    case 'PreCompact':
      setActivity(office, activity({ kind: 'compact', variant: '' }, now));
      break;
    case 'PostCompact':
      setActivity(office, activity({ kind: 'thinking', variant: '' }, now));
      break;
    case 'SessionEnd':
      if (event.reason === 'clear' || event.reason === 'resume') office.clearedAt = now;
      else leave(office, now);
      break;
    case 'PreToolUse':
    case 'PostToolUse':
    case 'PostToolUseFailure':
    case 'PermissionRequest':
      applyToolEvent(office, office, event, now);
      break;
  }
}

function applyHelperEvent(office: OfficeState, event: HookEvent, agentId: string, now: number): void {
  const index = office.helpers.findIndex((helper) => helper.id === agentId);
  if (event.hook_event_name === 'SubagentStop') {
    if (index >= 0) office.helpers.splice(index, 1);
    return;
  }
  let helper = office.helpers[index];
  if (!helper) {
    // The end of a tool cannot bring back a stopped helper: async hooks can deliver it after `SubagentStop`.
    if (event.hook_event_name === 'PostToolUse' || event.hook_event_name === 'PostToolUseFailure') {
      remember(office.finishedTools, event.tool_use_id);
      return;
    }
    helper = {
      id: agentId,
      agent: office.agent,
      type: event.agent_type ?? '',
      activity: activity({ kind: 'thinking', variant: '' }, now),
      errorAt: null,
      activeTool: undefined,
      toolDoneAt: undefined,
      approval: undefined,
      lastEvent: now,
    };
    office.helpers.push(helper);
  }
  helper.lastEvent = now;
  // A running foreground subagent's transcript does not tell its type; its hooks do.
  helper.type ||= event.agent_type ?? '';
  applyToolEvent(helper, office, event, now);
}

// Async hooks arrive out of order, so `PreToolUse` and its `PostToolUse` pair by `tool_use_id`.
// Each tool counts once and ends once, whether hooks, the transcript or both report it. `office` holds the tool ids
// and the tool count, shared by the office and its helpers.
function applyToolEvent(actor: Actor, office: OfficeState, event: HookEvent, now: number): void {
  switch (event.hook_event_name) {
    case 'PreToolUse': {
      const id = event.tool_use_id;
      if (id && (office.startedTools.includes(id) || office.finishedTools.includes(id))) return;
      remember(office.startedTools, id);
      office.tools += 1;
      actor.activeTool = id;
      setActivity(actor, toolActivity(event.tool_name ?? '', event.tool_input ?? {}, now, office.agent));
      break;
    }
    case 'PostToolUse':
    case 'PostToolUseFailure': {
      const id = event.tool_use_id;
      if (id && office.finishedTools.includes(id)) return;
      remember(office.finishedTools, id);
      if (
        event.hook_event_name === 'PostToolUseFailure' ||
        event.tool_response?.is_error ||
        event.tool_response?.interrupted
      )
        actor.errorAt = now;
      if (!id || id !== actor.activeTool) return;
      actor.activeTool = undefined;
      actor.approval = undefined;
      actor.toolDoneAt = now;
      break;
    }
    case 'PermissionRequest':
      setActivity(actor, activity({ kind: 'asking', variant: 'permission' }, now));
      actor.approval = toolActivity(event.tool_name ?? '', event.tool_input ?? {}, now, office.agent);
      break;
  }
}

function remember(toolIds: string[], id: string | undefined): void {
  if (!id || toolIds.includes(id)) return;
  toolIds.push(id);
  if (toolIds.length > toolIdsKept) toolIds.shift();
}

function setActivity(actor: Actor, next: Activity): void {
  actor.activity = next;
  actor.toolDoneAt = undefined;
  actor.approval = undefined;
}

function activity(look: ActivityLook, now: number): Activity {
  return { ...look, detail: '', since: now };
}

function leave(office: OfficeState, now: number): void {
  office.leaving = true;
  setActivity(office, activity({ kind: 'leave', variant: '' }, now));
}

function setModel(office: OfficeState, model: string, now: number): void {
  office.model = model;
  office.modelAt = now;
}

const agentNames: Record<Agent, string> = { claude: 'Claude', codex: 'Codex', agy: 'Antigravity' };

function officeName(office: OfficeState): string {
  return office.title || office.registryName || baseName(office.cwd) || agentNames[office.agent];
}

// The registry shows `waiting` while a permission dialog is open; when it changes, the person has answered.
// No hook tells that, so a waiting tool shows its own activity from then until it ends.
function useInfo(office: OfficeState, info: SessionInfo, now: number): void {
  if (office.status === 'waiting' && info.status !== 'waiting') {
    for (const actor of [office, ...office.helpers]) {
      if (actor.approval) setActivity(actor, { ...actor.approval, since: now });
    }
  }
  office.status = info.status;
  office.pid = info.pid;
  office.parentPid = info.parentPid;
  office.desktop = info.desktop;
  office.registryName = info.name;
  office.name = officeName(office);
}

// Same session, else same process, else a `/clear` or `/resume` in the same folder moments ago.
function findOffice(
  state: VillageState,
  event: HookEvent,
  info: SessionInfo | undefined,
  now: number,
  agent: Agent,
): OfficeState | undefined {
  if (agent !== 'claude') return state.offices.get(officeKey(agent, event.session_id));
  const match = findClaudeOffice(state, event.session_id, info?.pid);
  if (match) return match;
  if (event.hook_event_name !== 'SessionStart' || (event.source !== 'clear' && event.source !== 'resume')) {
    return undefined;
  }
  return [...state.offices.values()].find(
    (office) =>
      office.agent === 'claude' &&
      office.cwd === event.cwd &&
      !office.leaving &&
      office.clearedAt !== undefined &&
      now - office.clearedAt <= clearLinkMs,
  );
}

function findClaudeOffice(state: VillageState, sessionId: string, pid?: number): OfficeState | undefined {
  let processOffice: OfficeState | undefined;
  for (const office of state.offices.values()) {
    if (office.agent !== 'claude') continue;
    if (office.sessionIds.has(sessionId)) return office;
    if (!processOffice && pid !== undefined && office.pid === pid && !office.leaving) processOffice = office;
  }
  return processOffice;
}

function officeKey(agent: Agent, sessionId: string): string {
  return agent === 'claude' ? sessionId : `${agent}:${sessionId}`;
}

function addOffice(state: VillageState, agent: Agent, sessionId: string, cwd: string, startedAt: number): OfficeState {
  const office: OfficeState = {
    key: officeKey(agent, sessionId),
    agent,
    name: '',
    cwd,
    project: state.projectOf(cwd),
    desktop: false,
    startedAt,
    model: '',
    effort: null,
    activity: activity({ kind: 'arrive', variant: '' }, startedAt),
    errorAt: null,
    todos: new Map(),
    taskSession: undefined,
    helpers: [],
    history: [],
    leaving: false,
    tools: 0,
    activeTool: undefined,
    toolDoneAt: undefined,
    approval: undefined,
    pid: undefined,
    parentPid: undefined,
    sessionIds: new Set([sessionId]),
    startedTools: [],
    finishedTools: [],
    lastEvent: startedAt,
    hookSeen: false,
    turnOpen: false,
    title: '',
    registryName: '',
    clearedAt: undefined,
    status: undefined,
    modelAt: 0,
    effortAt: 0,
  };
  office.name = officeName(office);
  state.offices.set(office.key, office);
  return office;
}

export function applyRegistry(state: VillageState, sessions: Map<string, RegistrySession>, now: number): void {
  for (const [sessionId, session] of sessions) {
    const office =
      findClaudeOffice(state, sessionId, session.pid) ??
      addOffice(state, 'claude', sessionId, session.cwd, session.startedAt);
    if (office.leaving) continue;
    office.sessionIds.add(sessionId);
    const before = office.status;
    useInfo(office, session, now);
    if (!office.hookSeen && office.status !== before) followStatus(office, now);
  }
}

// Without hooks the registry status tells first when a turn starts or ends, and alone when a dialog waits.
function followStatus(office: OfficeState, now: number): void {
  const { kind, variant } = office.activity;
  if (office.status === 'waiting') showWaiting(office, now);
  else if (office.status === 'idle') {
    if (kind !== 'idle') setActivity(office, activity({ kind: 'idle', variant: '' }, now));
  } else if (kind === 'idle' || kind === 'arrive' || variant === 'permission') {
    setActivity(office, activity({ kind: 'thinking', variant: '' }, now));
  }
}

// The registry shows no tool, so the waiting tool is the one running; it shows once the person answers.
function showWaiting(office: OfficeState, now: number): void {
  if (office.status !== 'waiting' || office.activity.kind === 'asking') return;
  const approval = office.activeTool ? office.activity : undefined;
  setActivity(office, activity({ kind: 'asking', variant: 'permission' }, now));
  office.approval = approval;
}

// The model and effort of a session's last answer in its transcript.
export function applyAnswer(state: VillageState, sessionId: string, answer: Answer): void {
  const office = findClaudeOffice(state, sessionId);
  if (!office || office.leaving) return;
  if (answer.at > office.modelAt) office.model = answer.model;
  if (answer.at > office.effortAt) office.effort = answer.effort;
}

export function applyCodexSession(state: VillageState, sessionId: string, title: string, desktop: boolean): void {
  const office = state.offices.get(officeKey('codex', sessionId));
  if (!office || office.leaving) return;
  if (title) office.title = title;
  office.desktop ||= desktop;
  office.name = officeName(office);
}

export function endProcess(state: VillageState, pid: number, now: number): void {
  for (const office of state.offices.values()) {
    if (office.pid === pid && !office.leaving) leave(office, now);
  }
}

export function tick(state: VillageState, now: number): void {
  for (const [key, office] of state.offices) {
    if (office.leaving) {
      if (now - office.activity.since >= fadeMs) state.offices.delete(key);
      continue;
    }
    const quietLimit = office.agent === 'agy' ? agyQuietMs : noPidQuietMs;
    if (office.pid === undefined && now - office.lastEvent >= quietLimit) {
      leave(office, now);
      continue;
    }
    office.helpers = office.helpers.filter((helper) => now - helper.lastEvent < helperQuietMs);
    for (const actor of [office, ...office.helpers]) {
      if (actor.toolDoneAt !== undefined && now - actor.toolDoneAt >= quietThinkingMs) {
        setActivity(actor, activity({ kind: 'thinking', variant: '' }, actor.toolDoneAt + quietThinkingMs));
      }
    }
  }
}

function toHelper({ id, agent, type, activity, errorAt }: HelperState): Helper {
  return { id, agent, type, activity, errorAt };
}

// A nested session is a helper named after its session; one that has only arrived rests, as it has no task.
function nestedHelper(office: OfficeState): Helper {
  const { activity, errorAt } = office;
  return {
    id: office.key,
    agent: office.agent,
    type: office.name,
    activity: activity.kind === 'arrive' ? { ...activity, kind: 'idle' } : activity,
    errorAt,
  };
}

// A Claude Code process started inside another one (by a script, `claude -p` in Bash, any tool) works as a helper
// in the topmost live office above it, with its own helpers. When that office leaves, it has its own house.
export function snapshot(state: VillageState): Village {
  const offices = [...state.offices.values()];
  const byPid = new Map<number, OfficeState>();
  for (const office of offices) {
    if (!office.leaving && office.pid !== undefined) byPid.set(office.pid, office);
  }
  const houseOf = (office: OfficeState): OfficeState | undefined => {
    if (office.parentPid === undefined) return undefined;
    const seen = new Set([office]);
    let root: OfficeState | undefined;
    let parent = byPid.get(office.parentPid);
    while (parent) {
      if (seen.has(parent)) return undefined;
      seen.add(parent);
      root = parent;
      parent = parent.parentPid === undefined ? undefined : byPid.get(parent.parentPid);
    }
    return root;
  };
  const houses: OfficeState[] = [];
  const nested = new Map<OfficeState, Helper[]>();
  for (const office of offices) {
    const house = houseOf(office);
    if (!house) houses.push(office);
    else if (!office.leaving) {
      nested.set(house, [...(nested.get(house) ?? []), nestedHelper(office), ...office.helpers.map(toHelper)]);
    }
  }
  return {
    offices: houses.map((office) => ({
      key: office.key,
      agent: office.agent,
      name: office.name,
      cwd: office.cwd,
      project: office.project,
      desktop: office.desktop,
      startedAt: office.startedAt,
      model: office.model,
      effort: office.effort,
      activity: office.activity,
      errorAt: office.errorAt,
      todos: [...office.todos.values()].slice(0, todosShown),
      helpers: [...office.helpers.map(toHelper), ...(nested.get(office) ?? [])],
      history: office.history,
      leaving: office.leaving,
      tools: office.tools,
    })),
  };
}
