import { open } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';

const maxBytes = 64 * 1024;
const titleSchema = z.object({ id: z.string(), thread_name: z.string() });
const rolloutSchema = z.object({
  type: z.literal('session_meta'),
  payload: z.object({ id: z.string(), originator: z.string() }),
});

async function readChunk(file: string, tail: boolean): Promise<string> {
  try {
    const handle = await open(file, 'r');
    try {
      const { size } = await handle.stat();
      const start = tail ? Math.max(0, size - maxBytes) : 0;
      const buffer = Buffer.alloc(Math.min(size, maxBytes));
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, start);
      return buffer.toString('utf8', 0, bytesRead);
    } finally {
      await handle.close();
    }
  } catch {
    return '';
  }
}

function readLine<T>(schema: z.ZodType<T>, line: string): T | undefined {
  try {
    return schema.parse(JSON.parse(line));
  } catch {
    return undefined;
  }
}

export async function codexSession(sessionId: string, transcript: string | undefined) {
  const codexHome = process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
  const indexFile = path.join(codexHome, 'session_index.jsonl');
  const relative = transcript ? path.relative(codexHome, transcript) : '';
  const rollout = transcript && relative.startsWith(`sessions${path.sep}`) ? readChunk(transcript, false) : '';
  const [lines, header] = await Promise.all([readChunk(indexFile, true), rollout]);
  const meta = readLine(rolloutSchema, header.split('\n', 1)[0] ?? '');
  let title = '';
  for (const line of lines.split('\n').reverse()) {
    const entry = readLine(titleSchema, line);
    if (entry?.id !== sessionId) continue;
    title = entry.thread_name;
    break;
  }
  return {
    title,
    desktop: meta?.payload.id === sessionId && /desktop/i.test(meta.payload.originator),
  };
}
