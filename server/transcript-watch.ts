import { type FSWatcher, watch } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { hasErrorCode } from './errors.ts';
import {
  readSubagent,
  type Subagent,
  type TranscriptLine,
  type TranscriptReader,
  transcriptReader,
} from './transcript.ts';

const watchDelay = 100;
// A subagent transcript untouched for this long belongs to a subagent that no longer runs.
const subagentQuietMs = 30 * 60 * 1000;
const subagentFile = /^agent-(.+)\.jsonl$/;

export type TranscriptBatch = { sessionId: string; subagent?: Subagent; lines: TranscriptLine[] };

type Session = {
  file: string;
  main: TranscriptReader;
  subagents: Map<string, TranscriptReader>;
  parentWatcher: FSWatcher | undefined;
  folderWatcher: FSWatcher | undefined;
  sessionWatcher: FSWatcher | undefined;
  // The session folder changed since the subagents were last listed.
  subagentsChanged: boolean;
  timer: NodeJS.Timeout | undefined;
  reading: Promise<void>;
  closed: boolean;
};

// Reads each tracked session's transcript and its subagents' transcripts (`<session id>/subagents/agent-<id>.jsonl`)
// when they change. The transcript's folder is watched for appends and for the session folder, which appears with the
// first subagent; the session folder is watched with its subfolders.
export function watchTranscripts(onBatch: (batch: TranscriptBatch) => void): {
  // The first file given for a session stays its transcript.
  read(sessionId: string, file: string): Promise<void>;
  keep(sessionIds: Set<string>): void;
  close(): void;
} {
  const sessions = new Map<string, Session>();

  function sessionFolder(sessionId: string, session: Session): string {
    return path.join(path.dirname(session.file), sessionId);
  }

  function watchFolders(sessionId: string, session: Session): void {
    const folder = path.dirname(session.file);
    session.folderWatcher ??= tryWatch(
      folder,
      false,
      (name) => {
        // Some platforms give no name, and a change inside the session folder can come as a path below it.
        if (name === null || name === path.basename(session.file) || name.startsWith(sessionId))
          schedule(sessionId, session);
      },
      () => {
        session.folderWatcher = undefined;
      },
    );
    if (session.folderWatcher) {
      session.parentWatcher?.close();
      session.parentWatcher = undefined;
    } else {
      // The first session in a start folder makes the transcript's folder.
      session.parentWatcher ??= tryWatch(
        path.dirname(folder),
        false,
        (name) => {
          if (name === path.basename(folder)) schedule(sessionId, session);
        },
        () => {
          session.parentWatcher = undefined;
        },
      );
    }
    if (session.sessionWatcher) return;
    session.sessionWatcher = tryWatch(
      sessionFolder(sessionId, session),
      true,
      () => {
        session.subagentsChanged = true;
        schedule(sessionId, session);
      },
      () => {
        session.sessionWatcher = undefined;
      },
    );
    // Subagents that started before the watch.
    if (session.sessionWatcher) session.subagentsChanged = true;
  }

  function schedule(sessionId: string, session: Session): void {
    if (session.timer || session.closed) return;
    session.timer = setTimeout(() => {
      session.timer = undefined;
      void read(sessionId, session.file).catch(console.warn);
    }, watchDelay);
  }

  async function readSession(sessionId: string, session: Session): Promise<void> {
    if (session.closed) return;
    watchFolders(sessionId, session);
    onBatch({ sessionId, lines: await session.main.read() });
    if (!session.subagentsChanged) return;
    session.subagentsChanged = false;
    const folder = path.join(sessionFolder(sessionId, session), 'subagents');
    let names: string[];
    try {
      names = await fs.readdir(folder);
    } catch (error) {
      if (!hasErrorCode(error, 'ENOENT')) console.warn(`Cannot list subagents ${folder}`, error);
      return;
    }
    for (const name of names) {
      const id = subagentFile.exec(name)?.[1];
      if (!id) continue;
      const file = path.join(folder, name);
      let reader = session.subagents.get(id);
      if (!reader && !(await recentlyChanged(file))) continue;
      const subagent = await readSubagent(path.join(folder, `agent-${id}.meta.json`), id);
      if (!reader && subagent.finished) continue;
      reader ??= transcriptReader(file);
      session.subagents.set(id, reader);
      onBatch({ sessionId, subagent, lines: await reader.read() });
      if (subagent.finished) session.subagents.delete(id);
    }
  }

  function read(sessionId: string, file: string): Promise<void> {
    let session = sessions.get(sessionId);
    if (!session) {
      session = {
        file,
        main: transcriptReader(file),
        subagents: new Map(),
        parentWatcher: undefined,
        folderWatcher: undefined,
        sessionWatcher: undefined,
        subagentsChanged: false,
        timer: undefined,
        reading: Promise.resolve(),
        closed: false,
      };
      sessions.set(sessionId, session);
    }
    const current = session;
    const next = () => readSession(sessionId, current);
    current.reading = current.reading.then(next, next);
    return current.reading;
  }

  function closeSession(session: Session): void {
    session.closed = true;
    clearTimeout(session.timer);
    session.parentWatcher?.close();
    session.folderWatcher?.close();
    session.sessionWatcher?.close();
  }

  return {
    read,
    keep(sessionIds) {
      for (const [sessionId, session] of sessions) {
        if (sessionIds.has(sessionId)) continue;
        closeSession(session);
        sessions.delete(sessionId);
      }
    },
    close() {
      for (const session of sessions.values()) closeSession(session);
      sessions.clear();
    },
  };
}

// A folder that does not exist yet, or a watch that failed, is watched again on a later read.
function tryWatch(
  folder: string,
  recursive: boolean,
  onChange: (name: string | null) => void,
  onClose: () => void,
): FSWatcher | undefined {
  try {
    const watcher = watch(folder, { recursive }, (_, name) => onChange(name));
    watcher.on('error', (error) => {
      if (!hasErrorCode(error, 'ENOENT')) console.warn(`Cannot watch ${folder}`, error);
      watcher.close();
      onClose();
    });
    return watcher;
  } catch (error) {
    if (!hasErrorCode(error, 'ENOENT')) console.warn(`Cannot watch ${folder}`, error);
    return undefined;
  }
}

async function recentlyChanged(file: string): Promise<boolean> {
  try {
    return Date.now() - (await fs.stat(file)).mtimeMs < subagentQuietMs;
  } catch (error) {
    if (!hasErrorCode(error, 'ENOENT')) console.warn(`Cannot read ${file}`, error);
    return false;
  }
}
