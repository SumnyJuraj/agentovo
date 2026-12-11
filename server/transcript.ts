import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { type HookEvent, toolInputSchema, toolResponseSchema } from '../shared/hook.ts';
import { type Effort, effortSchema } from '../shared/village.ts';
import { claudeDir } from './claude-dir.ts';
import { hasErrorCode } from './errors.ts';

const tailBytes = 64 * 1024;

const blockSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('tool_use'), id: z.string(), name: z.string(), input: toolInputSchema.catch({}) }),
  z.object({
    type: z.literal('tool_result'),
    tool_use_id: z.string(),
    is_error: z.boolean().optional().catch(undefined),
  }),
  z.object({ type: z.literal('text'), text: z.string() }),
]);
type Block = z.infer<typeof blockSchema>;

// Blocks of other types (thinking, image) and blocks that do not match are left out.
const contentSchema = z
  .union([z.string(), z.array(z.unknown())])
  .transform((content): Block[] =>
    typeof content === 'string'
      ? [{ type: 'text', text: content }]
      : content.flatMap((block) => {
          const parsed = blockSchema.safeParse(block);
          return parsed.success ? [parsed.data] : [];
        }),
  )
  .catch([]);

// The transcript format is undocumented, so only the fields Agentovo uses are checked and the rest may change freely.
const lineSchema = z.looseObject({
  type: z.string(),
  subtype: z.string().optional().catch(undefined),
  timestamp: z.string().optional(),
  isSidechain: z.boolean().optional(),
  isMeta: z.boolean().optional().catch(undefined),
  isCompactSummary: z.boolean().optional().catch(undefined),
  effort: effortSchema.optional().catch(undefined),
  message: z.looseObject({ model: z.string().optional(), content: contentSchema.optional() }).optional(),
  // The result object of the line's one tool, as a `PostToolUse` hook gets it.
  toolUseResult: toolResponseSchema,
});

export type TranscriptLine = z.infer<typeof lineSchema>;

// Where Claude Code keeps a session's transcript: its start folder with every character outside [A-Za-z0-9] as `-`.
export function transcriptPath(cwd: string, sessionId: string): string {
  return path.join(claudeDir(), 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-'), `${sessionId}.jsonl`);
}

// Reads the lines appended to a transcript since the last read. The first read and a truncated file read only the last
// `tailBytes`; a line still being written waits for the next read.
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
      const jump = offset < 0 || size < offset;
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

// A subagent writes its own transcript next to a `.meta.json` with its type and `finished` once it ends. A background
// subagent's meta file appears when it starts, a foreground one's only when it ends.
export type Subagent = { id: string; type: string; finished: boolean };

const subagentMetaSchema = z.looseObject({
  agentType: z.string().catch(''),
  finished: z.boolean().optional().catch(undefined),
});

export async function readSubagent(metaFile: string, id: string): Promise<Subagent> {
  try {
    const meta = subagentMetaSchema.parse(JSON.parse(await fs.readFile(metaFile, 'utf8')));
    return { id, type: meta.agentType, finished: meta.finished ?? false };
  } catch (error) {
    // A watch event can arrive while Claude Code is writing the file.
    if (!(error instanceof SyntaxError) && !hasErrorCode(error, 'ENOENT')) {
      console.warn(`Cannot read subagent ${metaFile}`, error);
    }
    return { id, type: '', finished: false };
  }
}

export type TranscriptEvent = { event: HookEvent; at: number };

// The hook events that a transcript's lines stand for, so both sources go through the same rules.
// Lines of a subagent's own transcript carry its id; a finished subagent ends with `SubagentStop`.
export function transcriptEvents(lines: TranscriptLine[], sessionId: string, subagent?: Subagent): TranscriptEvent[] {
  const base = { session_id: sessionId, agent_id: subagent?.id, agent_type: subagent?.type };
  const events = lines.flatMap((line): TranscriptEvent[] => {
    if (!line.timestamp || (!subagent && line.isSidechain)) return [];
    const at = Date.parse(line.timestamp);
    return lineEvents(line, base, subagent !== undefined).map((event) => ({ event, at }));
  });
  if (subagent?.finished) events.push({ event: { ...base, hook_event_name: 'SubagentStop' }, at: Date.now() });
  return events;
}

type EventBase = Pick<HookEvent, 'session_id' | 'agent_id' | 'agent_type'>;

// Local commands (`/model`, `!ls`) are written as user lines but start no turn.
const localCommand = /^<(command-|local-command|bash-)/;

function lineEvents(line: TranscriptLine, base: EventBase, inSubagent: boolean): HookEvent[] {
  const content = line.message?.content ?? [];
  switch (line.type) {
    case 'assistant':
      return content.flatMap((block): HookEvent[] =>
        block.type === 'tool_use'
          ? [
              {
                ...base,
                hook_event_name: 'PreToolUse',
                tool_use_id: block.id,
                tool_name: block.name,
                tool_input: block.input,
              },
            ]
          : [],
      );
    case 'user': {
      const results = content.flatMap((block): HookEvent[] =>
        block.type === 'tool_result'
          ? [
              {
                ...base,
                hook_event_name: block.is_error ? 'PostToolUseFailure' : 'PostToolUse',
                tool_use_id: block.tool_use_id,
                tool_response: { task: line.toolUseResult?.task },
              },
            ]
          : [],
      );
      if (results.length > 0) return results;
      if (inSubagent) return [{ ...base, hook_event_name: 'SubagentStart' }];
      const text = content.find((block) => block.type === 'text')?.text ?? '';
      if (line.isMeta || line.isCompactSummary || localCommand.test(text)) return [];
      if (text.startsWith('[Request interrupted')) return [{ ...base, hook_event_name: 'Interrupt' }];
      return [{ ...base, hook_event_name: 'UserPromptSubmit' }];
    }
    case 'system':
      if (inSubagent) return [];
      // `claude -p` ends a turn with `stop_hook_summary` only; an interactive session adds `turn_duration`.
      if (line.subtype === 'stop_hook_summary' || line.subtype === 'turn_duration') {
        return [{ ...base, hook_event_name: 'Stop' }];
      }
      if (line.subtype === 'compact_boundary') return [{ ...base, hook_event_name: 'PostCompact' }];
      return [];
    default:
      return [];
  }
}
