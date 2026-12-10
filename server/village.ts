import type { HookEvent } from '../shared/hook.ts';
import type { Activity, Effort, Helper, Office, Todo, Village } from '../shared/village.ts';
import { toolActivity } from './activity.ts';

export type SessionInfo = { pid: number; name: string; desktop: boolean; status: 'busy' | 'idle' };
export type RegistrySession = SessionInfo & { cwd: string; startedAt: number };
type OfficeState = Office & {
  pid: number | undefined;
  sessionIds: Set<string>;
  finished: string[];
  activeTool: string | undefined;
  lastEvent: number;
  helperTimes: Map<string, number>;
  stopTimes: Map<string, number>;
};
export type VillageState = { offices: Map<string, OfficeState> };
const activity = (kind: Activity['kind'], now: number, variant = '', detail = ''): Activity => ({
  kind,
  variant,
  detail,
  since: now,
});

export function createVillage(): VillageState {
  return { offices: new Map() };
}

export function applyEvent(state: VillageState, event: HookEvent, now: number, info: SessionInfo | undefined): void {
  const key = officeKey(state, event, info, now);
  let office = state.offices.get(key);
  if (!office) {
    office = makeOffice(key, event, now, info);
    state.offices.set(key, office);
  }
  office.lastEvent = now;
  office.leaving = false;
  office.sessionIds.add(event.session_id);
  if (info) {
    office.pid = info.pid;
    office.name = info.name || office.name;
    office.desktop = info.desktop;
  }
  if (event.effort?.level && ['low', 'medium', 'high', 'xhigh', 'max'].includes(event.effort.level))
    office.effort = event.effort.level as Effort;
  if (event.agent_id) {
    let helper = office.helpers.find((item) => item.id === event.agent_id);
    if (!helper) {
      helper = { id: event.agent_id, type: event.agent_type ?? '', activity: activity('thinking', now), errorAt: 0 };
      office.helpers.push(helper);
    }
    office.helperTimes.set(event.agent_id, now);
    if (event.hook_event_name === 'SubagentStop') office.stopTimes.set(event.agent_id, now);
    else office.stopTimes.delete(event.agent_id);
    updateActivity(event, now, helper);
    return;
  }
  switch (event.hook_event_name) {
    case 'SessionStart':
      office.name = event.session_title || office.name;
      office.activity = activity('arrive', now);
      break;
    case 'UserPromptSubmit':
      office.activity = activity('thinking', now, 'prompt');
      break;
    case 'PreToolUse':
      if (!event.tool_use_id || !office.finished.includes(event.tool_use_id)) {
        office.activeTool = event.tool_use_id;
        office.activity = toolActivity(event.tool_name ?? '', event.tool_input ?? {}, now);
      }
      break;
    case 'PostToolUse':
      if (!event.tool_use_id || event.tool_use_id === office.activeTool) {
        office.activity = activity('thinking', now);
        if (event.tool_use_id) {
          office.finished.push(event.tool_use_id);
          office.finished = office.finished.slice(-200);
        }
        office.activeTool = undefined;
      }
      break;
    case 'PermissionRequest':
      office.activity = activity('asking', now, 'permission');
      break;
    case 'Interrupt':
      office.activity = activity('idle', now);
      break;
    case 'StopFailure':
      office.activity = activity('idle', now, 'error');
      office.errorAt = now;
      break;
    case 'Stop':
      office.activity = activity('idle', now);
      break;
    case 'PreCompact':
      office.activity = activity('compact', now);
      break;
    case 'PostCompact':
      office.activity = activity('thinking', now);
      break;
    case 'PostModelSwitch':
      office.model = event.to_model ?? office.model;
      break;
    case 'Notification':
      if (
        ['permission_prompt', 'elicitation_dialog', 'elicitation_url_dialog', 'quota_auto_resume_stale'].includes(
          event.notification_type ?? '',
        )
      )
        office.activity = activity('asking', now, 'permission');
      else if (event.notification_type === 'idle_prompt') office.activity = activity('idle', now);
      break;
    case 'SessionEnd':
      if (!['clear', 'resume'].includes(event.reason ?? '')) office.leaving = true;
      break;
  }
  if (event.model) office.model = event.model;
  if (event.hook_event_name === 'PreToolUse' && event.tool_name === 'TodoWrite')
    office.todos = parseTodos(event.tool_input?.todos);
}

function updateActivity(event: HookEvent, now: number, helper: Helper): void {
  if (event.hook_event_name === 'PreToolUse')
    helper.activity = toolActivity(event.tool_name ?? '', event.tool_input ?? {}, now);
  else if (event.hook_event_name === 'PostToolUse') helper.activity = activity('thinking', now);
}
function parseTodos(value: unknown): Todo[] {
  return Array.isArray(value)
    ? value.slice(0, 7).map((item) => ({
        text: String(item.content ?? '').slice(0, 40),
        status: ['pending', 'in_progress', 'completed'].includes(item.status) ? item.status : 'pending',
      }))
    : [];
}
function makeOffice(key: string, event: HookEvent, now: number, info?: SessionInfo): OfficeState {
  return {
    key,
    name: event.session_title || info?.name || event.cwd?.split(/[\\/]/).pop() || 'Claude',
    cwd: event.cwd ?? '',
    desktop: info?.desktop ?? false,
    startedAt: now,
    model: event.model ?? '',
    effort: null,
    activity: activity('arrive', now),
    errorAt: 0,
    todos: [],
    helpers: [],
    history: [],
    leaving: false,
    pid: info?.pid,
    sessionIds: new Set([event.session_id]),
    finished: [],
    activeTool: undefined,
    lastEvent: now,
    helperTimes: new Map(),
    stopTimes: new Map(),
  };
}
function officeKey(state: VillageState, event: HookEvent, info: SessionInfo | undefined, now: number): string {
  if (info) {
    const found = [...state.offices.values()].find((item) => item.pid === info.pid);
    if (found) return found.key;
  }
  if (['clear', 'resume'].includes(event.source ?? '')) {
    const found = [...state.offices.values()].find((item) => item.cwd === event.cwd && now - item.lastEvent <= 5000);
    if (found) return found.key;
  }
  return event.session_id;
}

export function applyRegistry(state: VillageState, sessions: Map<string, RegistrySession>, now: number): void {
  for (const [id, info] of sessions) {
    const office = state.offices.get(id) ?? [...state.offices.values()].find((item) => item.pid === info.pid);
    if (office) {
      office.pid = info.pid;
      office.name = info.name || office.name;
      office.desktop = info.desktop;
      if (!office.lastEvent) office.activity = activity(info.status === 'busy' ? 'thinking' : 'idle', now);
    } else {
      const created = makeOffice(
        id,
        { session_id: id, hook_event_name: 'SessionStart', cwd: info.cwd, model: '' },
        info.startedAt,
        info,
      );
      created.activity = activity(info.status === 'busy' ? 'thinking' : 'idle', now);
      state.offices.set(id, created);
    }
  }
}
export function endProcess(state: VillageState, pid: number, now: number): void {
  for (const office of state.offices.values())
    if (office.pid === pid) {
      office.leaving = true;
      office.activity = activity('leave', now);
      office.lastEvent = now;
    }
}
export function tick(state: VillageState, now: number): void {
  for (const [key, office] of state.offices) {
    if (
      (!office.pid && now - office.lastEvent >= 10800000) ||
      office.helpers.some((helper) => now - (office.helperTimes.get(helper.id) ?? now) >= 1800000)
    )
      office.leaving = true;
    office.helpers = office.helpers.filter(
      (helper) => now - (office.helperTimes.get(helper.id) ?? now) < 1800000 && !office.stopTimes.has(helper.id),
    );
    if (office.leaving && now - office.activity.since >= 7000) state.offices.delete(key);
  }
}
export function snapshot(state: VillageState, now: number): Village {
  return {
    now,
    offices: [...state.offices.values()].map(
      ({
        pid: _pid,
        sessionIds: _sessions,
        finished: _finished,
        activeTool: _active,
        lastEvent: _last,
        helperTimes: _times,
        stopTimes: _stops,
        ...office
      }) => office,
    ),
  };
}
