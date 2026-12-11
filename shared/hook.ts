import { z } from 'zod';
import { effortSchema } from './village.ts';

// Keep only the text that can reach an activity label or the chalkboard.
const label = z
  .string()
  .transform((text) => text.slice(0, 500))
  .optional()
  .catch(undefined);
const todoSchema = z.object({
  content: z
    .string()
    .transform((text) => text.slice(0, 40))
    .catch(''),
  status: z.enum(['pending', 'in_progress', 'completed']).catch('pending'),
});
export const toolInputSchema = z.object({
  file_path: label,
  filePath: label,
  notebook_path: label,
  path: label,
  pattern: label,
  query: label,
  url: label,
  command: label,
  description: label,
  todos: z
    .array(todoSchema)
    .transform((todos) => todos.slice(0, 7))
    .optional()
    .catch(undefined),
});

export type ToolInput = z.infer<typeof toolInputSchema>;

const toolResponseSchema = z
  .object({
    is_error: z.boolean().optional().catch(undefined),
    interrupted: z.boolean().optional().catch(undefined),
  })
  .optional()
  .catch(undefined);
const common = {
  session_id: z.string(),
  cwd: z.string().optional(),
  transcript_path: z.string().optional(),
  agent_id: z.string().optional(),
  agent_type: z.string().optional(),
  effort: z.object({ level: effortSchema.optional().catch(undefined) }).optional(),
  model: z.string().optional(),
};
const hookEventSchema = z.discriminatedUnion('hook_event_name', [
  z.object({
    ...common,
    hook_event_name: z.literal('SessionStart'),
    source: z.string().optional(),
    session_title: z.string().optional(),
  }),
  z.object({ ...common, hook_event_name: z.literal('SessionEnd'), reason: z.string().optional() }),
  z.object({ ...common, hook_event_name: z.literal('Notification'), notification_type: z.string().optional() }),
  z.object({ ...common, hook_event_name: z.literal('PostModelSwitch'), to_model: z.string().optional() }),
  z.object({
    ...common,
    hook_event_name: z.literal(['PreToolUse', 'PermissionRequest']),
    tool_use_id: z.string().optional(),
    tool_name: z.string().optional(),
    tool_input: toolInputSchema.optional(),
  }),
  z.object({
    ...common,
    hook_event_name: z.literal(['PostToolUse', 'PostToolUseFailure']),
    tool_use_id: z.string().optional(),
    tool_response: toolResponseSchema,
  }),
  z.object({
    ...common,
    hook_event_name: z.literal([
      'UserPromptSubmit',
      'Stop',
      'Interrupt',
      'StopFailure',
      'PreCompact',
      'PostCompact',
      'SubagentStart',
      'SubagentStop',
      'Unknown',
    ]),
  }),
]);

const knownEvents = new Set<string>(
  hookEventSchema.options.flatMap((option) => [...option.shape.hook_event_name.values]),
);

export type HookEvent = z.infer<typeof hookEventSchema>;

export function parseHookEvent(json: unknown): HookEvent {
  if (
    typeof json === 'object' &&
    json !== null &&
    'hook_event_name' in json &&
    typeof json.hook_event_name === 'string'
  ) {
    const name = json.hook_event_name;
    if (!knownEvents.has(name)) {
      return hookEventSchema.parse({ ...json, hook_event_name: 'Unknown' });
    }
  }
  return hookEventSchema.parse(json);
}
