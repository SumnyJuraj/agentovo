import { execFile } from 'node:child_process';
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

function toSession(file: RegistryFile, parentPid: number | undefined): RegistrySession {
  return {
    pid: file.pid,
    parentPid,
    // A derived name is the folder name plus a suffix; only a name the person or the app chose counts.
    name: file.nameSource === 'derived' ? '' : (file.name ?? ''),
    desktop: file.entrypoint === 'claude-desktop',
    status:
      file.status === undefined || file.status === 'idle' ? 'idle' : file.status === 'waiting' ? 'waiting' : 'busy',
    cwd: file.cwd,
    startedAt: file.startedAt,
  };
}

function readFiles(): RegistryFile[] {
  let names: string[];
  try {
    names = fs.readdirSync(sessionsDir);
  } catch {
    return [];
  }
  return names
    .filter((name) => registryFileName.test(name))
    .map((name) => readFile(path.join(sessionsDir, name)))
    .filter((file): file is RegistryFile => file !== undefined && isAlive(file.pid));
}

// Every process as pid → parent pid, the way the `pidtree` package lists them. A failed listing gives an empty map,
// and each session keeps its own office.
function listProcesses(): Promise<Map<number, number>> {
  const powershellCommand =
    "$ProgressPreference = 'SilentlyContinue'; " +
    'Get-CimInstance -ClassName Win32_Process | ForEach-Object { "$($_.ProcessId) $($_.ParentProcessId)" }';
  const [command, args] =
    process.platform === 'win32'
      ? [
          'powershell',
          // An encoded command needs no quoting on the Windows command line.
          [
            '-NoProfile',
            '-NonInteractive',
            '-EncodedCommand',
            Buffer.from(powershellCommand, 'utf16le').toString('base64'),
          ],
        ]
      : ['ps', ['-A', '-o', 'pid=,ppid=']];
  return new Promise((resolve) => {
    execFile(command, args, { windowsHide: true }, (error, stdout) => {
      const parents = new Map<number, number>();
      if (!error) {
        for (const [, pid, ppid] of stdout.matchAll(/^\s*(\d+)\s+(\d+)\s*$/gm)) parents.set(Number(pid), Number(ppid));
      }
      resolve(parents);
    });
  });
}

// The nearest tracked pid above each tracked pid in the process tree.
export function nearestAncestors(parents: Map<number, number>, tracked: Set<number>): Map<number, number> {
  const nearest = new Map<number, number>();
  for (const pid of tracked) {
    // A process can be its own parent (pid 0 on Windows), so the walk stops at a pid it has seen.
    const seen = new Set([pid]);
    for (let up = parents.get(pid); up !== undefined && !seen.has(up); up = parents.get(up)) {
      if (tracked.has(up)) {
        nearest.set(pid, up);
        break;
      }
      seen.add(up);
    }
  }
  return nearest;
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
  let parents = new Map<number, number>();
  let listedPids = '';
  let listing = 0;

  function refresh(): void {
    const files = readFiles();
    const livePids = new Set(files.map((file) => file.pid));
    const nearest = nearestAncestors(parents, livePids);
    const next = new Map(files.map((file) => [file.sessionId, toSession(file, nearest.get(file.pid))]));
    const endedPids = new Set([...sessions.values()].map((session) => session.pid).filter((pid) => !livePids.has(pid)));
    const changed = JSON.stringify([...sessions]) !== JSON.stringify([...next]);
    sessions = next;
    for (const pid of endedPids) onEnd(pid);
    if (changed) onChange(sessions);
    const pidList = [...livePids].sort().join();
    if (pidList !== listedPids) {
      listedPids = pidList;
      relist();
    }
  }

  // A process that starts or ends changes the tree, so every change of the tracked pids lists the processes once more.
  function relist(): void {
    const id = ++listing;
    listProcesses().then((list) => {
      if (id !== listing) return;
      parents = list;
      refresh();
    });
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
      // A listing in flight finds a newer id and is dropped.
      listing += 1;
      clearInterval(timer);
      watcher?.close();
    },
  };
}
