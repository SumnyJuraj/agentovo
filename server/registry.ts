import { execFile } from 'node:child_process';
import { type FSWatcher, watch as watchDirectory } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { claudeDir } from './claude-dir.ts';
import { hasErrorCode } from './errors.ts';
import type { RegistrySession, SessionInfo } from './village.ts';

const registryFileName = /^\d+\.json$/;
const livenessInterval = 4000;
const watchDelay = 50;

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
    return hasErrorCode(error, 'EPERM');
  }
}

async function readSession(file: string): Promise<RegistryFile | undefined> {
  try {
    return registryFileSchema.parse(JSON.parse(await readFile(file, 'utf8')));
  } catch (error) {
    // A watch event can arrive while Claude Code is writing the registry file.
    if (!(error instanceof SyntaxError) && !hasErrorCode(error, 'ENOENT')) {
      console.warn(`Cannot read session registry file ${file}`, error);
    }
    return undefined;
  }
}

// `shell` is a session between turns while a background shell of it runs.
function sessionStatus(status: string | undefined): SessionInfo['status'] {
  if (status === undefined || status === 'idle' || status === 'shell') return 'idle';
  return status === 'waiting' ? 'waiting' : 'busy';
}

function toSession(file: RegistryFile, parentPid: number | undefined): RegistrySession {
  return {
    pid: file.pid,
    parentPid,
    // A derived name is the folder name plus a suffix; only a name the person or the app chose counts.
    name: file.nameSource === 'derived' ? '' : (file.name ?? ''),
    desktop: file.entrypoint === 'claude-desktop',
    status: sessionStatus(file.status),
    cwd: file.cwd,
    startedAt: file.startedAt,
  };
}

async function readFiles(dir: string): Promise<RegistryFile[] | undefined> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch (error) {
    if (hasErrorCode(error, 'ENOENT')) return [];
    console.warn(`Cannot list session registry ${dir}`, error);
    return undefined;
  }
  const files = await Promise.all(
    names.filter((name) => registryFileName.test(name)).map((name) => readSession(path.join(dir, name))),
  );
  return files.filter((file): file is RegistryFile => file !== undefined && isAlive(file.pid));
}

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
      if (error) console.warn('Cannot list session processes', error);
      else {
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

function sameSessions(a: Map<string, RegistrySession>, b: Map<string, RegistrySession>): boolean {
  if (a.size !== b.size) return false;
  for (const [id, session] of a) {
    const other = b.get(id);
    if (
      !other ||
      session.pid !== other.pid ||
      session.parentPid !== other.parentPid ||
      session.name !== other.name ||
      session.desktop !== other.desktop ||
      session.status !== other.status ||
      session.cwd !== other.cwd ||
      session.startedAt !== other.startedAt
    )
      return false;
  }
  return true;
}

// The registry is `sessions/<pid>.json` in the Claude config directory.
export function watchRegistry(
  onChange: (sessions: Map<string, RegistrySession>) => void,
  onEnd: (pid: number) => void,
): {
  lookup(sessionId: string): Promise<SessionInfo | undefined>;
  close(): void;
} {
  const dir = path.join(claudeDir(), 'sessions');
  let sessions = new Map<string, RegistrySession>();
  let watcher: FSWatcher | undefined;
  let watchTimer: NodeJS.Timeout | undefined;
  let reading: Promise<void> | undefined;
  let parents = new Map<number, number>();
  let listedPids = '';
  let listing = 0;
  let closed = false;

  function publish(files: RegistryFile[], livePids: Set<number>): void {
    const nearest = nearestAncestors(parents, livePids);
    const next = new Map(files.map((file) => [file.sessionId, toSession(file, nearest.get(file.pid))]));
    const endedPids = new Set([...sessions.values()].map((session) => session.pid).filter((pid) => !livePids.has(pid)));
    const changed = !sameSessions(sessions, next);
    sessions = next;
    for (const pid of endedPids) onEnd(pid);
    if (changed) onChange(sessions);
  }

  async function readRegistry(): Promise<void> {
    const files = await readFiles(dir);
    if (closed || !files) return;
    const livePids = new Set(files.map((file) => file.pid));
    publish(files, livePids);
    const pidList = [...livePids].sort((a, b) => a - b).join();
    if (pidList === listedPids) return;
    listedPids = pidList;
    const id = ++listing;
    void listProcesses()
      .then((list) => {
        if (closed || id !== listing) return;
        parents = list;
        scheduleRead();
      })
      .catch(console.warn);
  }

  function refresh(): Promise<void> {
    reading ??= readRegistry().finally(() => {
      reading = undefined;
    });
    return reading;
  }

  function scheduleRead(): void {
    if (watchTimer) return;
    watchTimer = setTimeout(async () => {
      watchTimer = undefined;
      try {
        await reading;
        if (!closed) await refresh();
      } catch (error) {
        console.warn(error);
      }
    }, watchDelay);
  }

  // The liveness timer retries the watch if the folder is missing.
  function watch(): void {
    try {
      watcher = watchDirectory(dir, scheduleRead);
    } catch (error) {
      if (!hasErrorCode(error, 'ENOENT')) console.warn(`Cannot watch session registry ${dir}`, error);
      return;
    }
    watcher.on('error', (error) => {
      if (!hasErrorCode(error, 'ENOENT')) console.warn(`Cannot watch session registry ${dir}`, error);
      watcher?.close();
      watcher = undefined;
    });
  }

  watch();
  void refresh().catch(console.warn);
  const timer = setInterval(() => {
    if (!watcher) watch();
    void refresh().catch(console.warn);
  }, livenessInterval);

  return {
    // A hook can arrive before the watch event for its registry file.
    async lookup(sessionId) {
      if (!closed && !sessions.has(sessionId)) await refresh();
      return sessions.get(sessionId);
    },
    close() {
      closed = true;
      clearInterval(timer);
      clearTimeout(watchTimer);
      watcher?.close();
    },
  };
}
