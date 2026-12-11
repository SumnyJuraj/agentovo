import { z } from 'zod';
import type { HookEvent } from '../shared/hook.ts';
import type { Activity, ActivityKind, Agent, Effort, Helper, Office, Todo, Village } from '../shared/village.ts';
import { toolActivity } from './activity.ts';
import type { Answer } from './transcript.ts';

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
const finishedToolsKept = 200;
const historySize = 4;

const efforts: Effort[] = ['low', 'medium', 'high', 'xhigh', 'max'];
const isEffort = (level: string): level is Effort => efforts.some((effort) => effort === level);
const askingNotifications = [
  'permission_prompt',
  'elicitation_dialog',
  'elicitation_url_dialog',
  'quota_auto_resume_stale',
];
const todosSchema = z.array(
  z.looseObject({
    content: z.string().catch(''),
    status: z.enum(['pending', 'in_progress', 'completed']).catch('pending'),
  }),
);

// Tool pairing of one character: the running tool, the end of the last tool, which turns into thinking after a quiet
// spell, and the tool that waits for the person's permission, shown once the person allows it.
type Tooling = { activeTool: string | undefined; toolDoneAt: number | undefined; approval: Activity | undefined };
type HelperState = Helper & Tooling & { lastEvent: number };
type OfficeState = Omit<Office, 'helpers'> &
  Tooling & {
    helpers: HelperState[];
    pid: number | undefined;
    parentPid: number | undefined;
    sessionIds: Set<string>;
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
type Actor = { activity: Activity; errorAt: number } & Tooling;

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
  if (event.effort && isEffort(event.effort.level)) {
    office.effort = event.effort.level;
    office.effortAt = now;
  }
  if (event.agent_id) {
    applyHelperEvent(office, event, event.agent_id, now);
    return;
  }
  // The chalkboard follows every todo list, also one whose tool event came out of order.
  if (event.hook_event_name === 'PreToolUse' && event.tool_name === 'TodoWrite') {
    office.todos = parseTodos(event.tool_input?.todos);
  }
  const before = office.activity;
  applyOfficeEvent(office, event, now);
  if (office.activity !== before) office.history = [office.activity, ...office.history].slice(0, historySize);
}

function applyOfficeEvent(office: OfficeState, event: HookEvent, now: number): void {
  switch (event.hook_event_name) {
    case 'SessionStart':
      if (event.session_title) office.title = event.session_title;
      office.name = officeName(office);
      // A compaction also starts a session; `PostCompact` shows it.
      if (event.source !== 'compact' && (office.agent !== 'codex' || office.history.length === 0)) {
        setActivity(office, activity('arrive', now));
      }
      break;
    case 'UserPromptSubmit':
      if (office.agent === 'agy' && office.turnOpen) break;
      office.turnOpen = true;
      setActivity(office, activity('thinking', now, 'prompt'));
      break;
    case 'Notification':
      // The prompt's notification comes seconds after `PermissionRequest` and keeps the waiting tool.
      if (askingNotifications.includes(event.notification_type ?? '')) {
        if (office.activity.variant !== 'permission') setActivity(office, activity('asking', now, 'permission'));
      } else if (event.notification_type === 'idle_prompt' && office.activity.kind !== 'idle') {
        setActivity(office, activity('idle', now));
      }
      break;
    case 'Stop':
      office.turnOpen = false;
      office.activeTool = undefined;
      setActivity(office, activity('idle', now, 'done'));
      break;
    case 'Interrupt':
      office.turnOpen = false;
      office.activeTool = undefined;
      setActivity(office, activity('idle', now));
      break;
    case 'StopFailure':
      office.turnOpen = false;
      office.activeTool = undefined;
      setActivity(office, activity('idle', now, 'error'));
      office.errorAt = now;
      break;
    case 'PostModelSwitch':
      if (event.to_model) setModel(office, event.to_model, now);
      break;
    case 'PreCompact':
      setActivity(office, activity('compact', now));
      break;
    case 'PostCompact':
      setActivity(office, activity('thinking', now));
      break;
    case 'SessionEnd':
      if (event.reason === 'clear' || event.reason === 'resume') office.clearedAt = now;
      else leave(office, now);
      break;
    default:
      applyToolEvent(office, office, event, now);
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
      rememberFinished(office.finishedTools, event.tool_use_id);
      return;
    }
    helper = {
      id: agentId,
      agent: office.agent,
      type: event.agent_type ?? '',
      activity: activity('thinking', now),
      errorAt: 0,
      activeTool: undefined,
      toolDoneAt: undefined,
      approval: undefined,
      lastEvent: now,
    };
    office.helpers.push(helper);
  }
  helper.lastEvent = now;
  applyToolEvent(helper, office, event, now);
}

// Async hooks arrive out of order, so `PreToolUse` and its `PostToolUse` pair by `tool_use_id`.
// `office` holds the finished tool ids and the tool count, shared by the office and its helpers.
function applyToolEvent(actor: Actor, office: OfficeState, event: HookEvent, now: number): void {
  const id = event.tool_use_id;
  switch (event.hook_event_name) {
    case 'PreToolUse':
      if (id && office.finishedTools.includes(id)) return;
      office.tools += 1;
      actor.activeTool = id;
      setActivity(actor, toolActivity(event.tool_name ?? '', event.tool_input ?? {}, now, office.agent));
      break;
    case 'PostToolUse':
    case 'PostToolUseFailure':
      rememberFinished(office.finishedTools, id);
      if (event.hook_event_name === 'PostToolUseFailure' || failedResponse(event.tool_response)) actor.errorAt = now;
      if (id !== actor.activeTool) return;
      actor.activeTool = undefined;
      actor.approval = undefined;
      actor.toolDoneAt = now;
      break;
    case 'PermissionRequest':
      setActivity(actor, activity('asking', now, 'permission'));
      actor.approval = toolActivity(event.tool_name ?? '', event.tool_input ?? {}, now, office.agent);
      break;
  }
}

function rememberFinished(finishedTools: string[], id: string | undefined): void {
  if (!id) return;
  finishedTools.push(id);
  if (finishedTools.length > finishedToolsKept) finishedTools.shift();
}

function failedResponse(response: unknown): boolean {
  if (typeof response !== 'object' || response === null) return false;
  return (
    ('is_error' in response && response.is_error === true) ||
    ('interrupted' in response && response.interrupted === true)
  );
}

function setActivity(actor: Actor, next: Activity): void {
  actor.activity = next;
  actor.toolDoneAt = undefined;
  actor.approval = undefined;
}

function activity(kind: ActivityKind, now: number, variant = ''): Activity {
  return { kind, variant, detail: '', since: now };
}

function leave(office: OfficeState, now: number): void {
  office.leaving = true;
  setActivity(office, activity('leave', now));
}

function parseTodos(value: unknown): Todo[] {
  const parsed = todosSchema.safeParse(value);
  if (!parsed.success) return [];
  return parsed.data.slice(0, 7).map((todo) => ({ text: todo.content.slice(0, 40), status: todo.status }));
}

function setModel(office: OfficeState, model: string, now: number): void {
  office.model = model;
  office.modelAt = now;
}

const agentNames: Record<Agent, string> = { claude: 'Claude', codex: 'Codex', agy: 'Antigravity' };

function officeName(office: OfficeState): string {
  return office.title || office.registryName || office.cwd.split(/[\\/]/).pop() || agentNames[office.agent];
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
  const offices = [...state.offices.values()].filter((office) => office.agent === 'claude');
  const bySession = offices.find((office) => office.sessionIds.has(event.session_id));
  if (bySession) return bySession;
  if (info) {
    const byPid = offices.find((office) => office.pid === info.pid && !office.leaving);
    if (byPid) return byPid;
  }
  if (event.hook_event_name !== 'SessionStart' || (event.source !== 'clear' && event.source !== 'resume')) {
    return undefined;
  }
  return offices.find(
    (office) =>
      office.cwd === event.cwd &&
      !office.leaving &&
      office.clearedAt !== undefined &&
      now - office.clearedAt <= clearLinkMs,
  );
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
    activity: activity('arrive', startedAt),
    errorAt: 0,
    todos: [],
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
    const offices = [...state.offices.values()];
    const office =
      offices.find((item) => item.agent === 'claude' && item.sessionIds.has(sessionId)) ??
      offices.find((item) => item.pid === session.pid && !item.leaving) ??
      addOffice(state, 'claude', sessionId, session.cwd, session.startedAt);
    if (office.leaving) continue;
    office.sessionIds.add(sessionId);
    useInfo(office, session, now);
    const kind = session.status === 'idle' ? 'idle' : 'thinking';
    if (!office.hookSeen && office.activity.kind !== kind) setActivity(office, activity(kind, now));
  }
}

// The model and effort of a session's last answer in its transcript.
export function applyAnswer(state: VillageState, sessionId: string, answer: Answer): void {
  const office = [...state.offices.values()].find(
    (item) => item.agent === 'claude' && item.sessionIds.has(sessionId) && !item.leaving,
  );
  if (!office) return;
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
        setActivity(actor, activity('thinking', actor.toolDoneAt + quietThinkingMs));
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
export function snapshot(state: VillageState, now: number): Village {
  const offices = [...state.offices.values()];
  const byPid = new Map<number, OfficeState>();
  for (const office of offices) {
    if (!office.leaving && office.pid !== undefined) byPid.set(office.pid, office);
  }
  const houseOf = (office: OfficeState): OfficeState | undefined => {
    const parent = office.parentPid === undefined ? undefined : byPid.get(office.parentPid);
    return parent && (houseOf(parent) ?? parent);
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
    now,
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
      todos: office.todos,
      helpers: [...office.helpers.map(toHelper), ...(nested.get(office) ?? [])],
      history: office.history,
      leaving: office.leaving,
      tools: office.tools,
    })),
  };
}
