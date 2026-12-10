import type { RegistrySession, SessionInfo } from './village.ts';

// Watches Claude Code's process registry (`sessions/<pid>.json` in the Claude config directory).
export function watchRegistry(_onChange: (sessions: Map<string, RegistrySession>) => void): {
  lookup(sessionId: string): SessionInfo | undefined;
  close(): void;
} {
  throw new Error('not implemented');
}
