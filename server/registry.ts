import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { claudeDir } from './claude-dir.ts';
import type { RegistrySession, SessionInfo } from './village.ts';

const sessionsDir = path.join(claudeDir, 'sessions');
const registryFileName = /^\d+\.json$/;
const livenessInterval = 4000;

// The registry is undocumented, so only the fields Agentovo uses are checked and the rest may change freely.
const registryFileSchema = z.looseObject({
  pid: z.number().int().positive(),
  sessionId: z.string(),
  cwd: z.string(),
  startedAt: z.number(),
  entrypoint: z.string().optional(),
  name: z.string().optional(),
  nameSource: z.string().optional(),
  status: z.string().optional(),
});

type RegistryFile = z.infer<typeof registryFileSchema>;

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: the process exists but belongs to another user.
    return error instanceof Error && 'code' in error && error.code === 'EPERM';
  }
}

function readFile(file: string): RegistryFile | undefined {
  try {
    return registryFileSchema.parse(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch {
    // Claude Code may be halfway through writing the file; the next watch event reads it again.
    return undefined;
  }
}

function toSession(file: RegistryFile): RegistrySession {
  return {
    pid: file.pid,
    // A derived name is the folder name plus a suffix; only a name the person or the app chose counts.
    name: file.nameSource === 'derived' ? '' : (file.name ?? ''),
    desktop: file.entrypoint === 'claude-desktop',
    status: file.status === undefined || file.status === 'idle' ? 'idle' : 'busy',
    cwd: file.cwd,
    startedAt: file.startedAt,
  };
}

function readSessions(): Map<string, RegistrySession> {
  const sessions = new Map<string, RegistrySession>();
  let names: string[];
  try {
    names = fs.readdirSync(sessionsDir);
  } catch {
    return sessions;
  }
  for (const name of names) {
    if (!registryFileName.test(name)) continue;
    const file = readFile(path.join(sessionsDir, name));
    if (file && isAlive(file.pid)) sessions.set(file.sessionId, toSession(file));
  }
  return sessions;
}

// Watches Claude Code's process registry (`sessions/<pid>.json` in the Claude config directory).
// `onEnd` gets the pid of a process whose file is gone or that is dead.
export function watchRegistry(
  onChange: (sessions: Map<string, RegistrySession>) => void,
  onEnd: (pid: number) => void,
): {
  lookup(sessionId: string): SessionInfo | undefined;
  close(): void;
} {
  let sessions = new Map<string, RegistrySession>();
  let watcher: fs.FSWatcher | undefined;
  const missed = new Set<string>();

  function refresh(): void {
    const next = readSessions();
    const livePids = new Set([...next.values()].map((session) => session.pid));
    const endedPids = new Set([...sessions.values()].map((session) => session.pid).filter((pid) => !livePids.has(pid)));
    const changed = JSON.stringify([...sessions]) !== JSON.stringify([...next]);
    sessions = next;
    for (const pid of endedPids) onEnd(pid);
    if (changed) onChange(sessions);
  }

  // The folder can be missing; the liveness timer retries the watch.
  function watch(): void {
    try {
      watcher = fs.watch(sessionsDir, refresh);
    } catch {
      return;
    }
    watcher.on('error', () => {
      watcher?.close();
      watcher = undefined;
    });
  }

  watch();
  refresh();
  const timer = setInterval(() => {
    if (!watcher) watch();
    refresh();
  }, livenessInterval);

  return {
    // A hook can arrive before the watch event of a fresh registry file, so a miss reads the folder once more.
    lookup(sessionId) {
      if (!sessions.has(sessionId) && !missed.has(sessionId)) {
        missed.add(sessionId);
        refresh();
      }
      return sessions.get(sessionId);
    },
    close() {
      clearInterval(timer);
      watcher?.close();
    },
  };
}
