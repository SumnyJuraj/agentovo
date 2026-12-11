import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { type Effort, effortSchema } from '../shared/village.ts';
import { claudeDir } from './claude-dir.ts';
import { hasErrorCode } from './errors.ts';

const tailBytes = 64 * 1024;

// The transcript format is undocumented, so only the fields Agentovo uses are checked and the rest may change freely.
const lineSchema = z.looseObject({
  type: z.string(),
  timestamp: z.string().optional(),
  isSidechain: z.boolean().optional(),
  effort: effortSchema.optional().catch(undefined),
  message: z.looseObject({ model: z.string().optional() }).optional(),
});

export type TranscriptLine = z.infer<typeof lineSchema>;

// Where Claude Code keeps a session's transcript: its start folder with every character outside [A-Za-z0-9] as `-`.
export function transcriptPath(cwd: string, sessionId: string): string {
  return path.join(claudeDir(), 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-'), `${sessionId}.jsonl`);
}

// Reads the lines appended to a transcript since the last read. The first read, a truncated file or a jump larger
// than `tailBytes` reads only the last `tailBytes`; a line still being written waits for the next read.
export type TranscriptReader = { read(): Promise<TranscriptLine[]> };

export function transcriptReader(file: string): TranscriptReader {
  let offset = -1;
  let reading = Promise.resolve<TranscriptLine[]>([]);

  async function readNew(): Promise<TranscriptLine[]> {
    let handle: fs.FileHandle;
    try {
      handle = await fs.open(file, 'r');
    } catch (error) {
      if (!hasErrorCode(error, 'ENOENT')) console.warn(`Cannot open transcript ${file}`, error);
      return [];
    }
    try {
      const { size } = await handle.stat();
      if (size === offset) return [];
      const jump = offset < 0 || size < offset || size - offset > tailBytes;
      const start = jump ? Math.max(0, size - tailBytes) : offset;
      const { buffer, bytesRead } = await handle.read(Buffer.alloc(size - start), 0, size - start, start);
      const chunk = buffer.subarray(0, bytesRead);
      const end = chunk.lastIndexOf('\n') + 1;
      // A tail that starts inside a line drops that line's end.
      const first = jump && start > 0 ? chunk.indexOf('\n') + 1 : 0;
      offset = start + end;
      return chunk.toString('utf8', Math.min(first, end), end).split('\n').flatMap(parseLine);
    } finally {
      await handle.close();
    }
  }

  return {
    read() {
      reading = reading.then(readNew, readNew);
      return reading;
    },
  };
}

function parseLine(text: string): TranscriptLine[] {
  if (!text.trim()) return [];
  try {
    const parsed = lineSchema.safeParse(JSON.parse(text));
    return parsed.success ? [parsed.data] : [];
  } catch {
    return [];
  }
}

// The model and effort of the session's last answer. A model without effort settings answers with no `effort`.
export type Answer = { model: string; effort: Effort | null; at: number };

export function lastAnswer(lines: TranscriptLine[]): Answer | undefined {
  for (const line of lines.toReversed()) {
    const model = line.message?.model;
    if (line.type !== 'assistant' || line.isSidechain || !model || model === '<synthetic>' || !line.timestamp) continue;
    const effort = line.effort ?? null;
    return { model, effort, at: Date.parse(line.timestamp) };
  }
  return undefined;
}
