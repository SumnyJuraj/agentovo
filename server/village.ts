import type { HookEvent } from '../shared/hook.ts';
import type { Office, Village } from '../shared/village.ts';

// What the registry file of a running Claude Code process tells about its session.
export type SessionInfo = { pid: number; name: string; desktop: boolean; status: 'busy' | 'idle' };

export type RegistrySession = SessionInfo & { cwd: string; startedAt: number };

export type VillageState = { offices: Map<string, Office> };

export function createVillage(): VillageState {
  throw new Error('not implemented');
}

export function applyEvent(
  _state: VillageState,
  _event: HookEvent,
  _now: number,
  _info: SessionInfo | undefined,
): void {
  throw new Error('not implemented');
}

// `sessions` is keyed by session id.
export function applyRegistry(_state: VillageState, _sessions: Map<string, RegistrySession>, _now: number): void {
  throw new Error('not implemented');
}

export function endProcess(_state: VillageState, _pid: number, _now: number): void {
  throw new Error('not implemented');
}

// Applies timeouts and finishes fades.
export function tick(_state: VillageState, _now: number): void {
  throw new Error('not implemented');
}

export function snapshot(_state: VillageState, _now: number): Village {
  throw new Error('not implemented');
}
