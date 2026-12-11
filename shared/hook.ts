import { z } from 'zod';
import { effortSchema } from './village.ts';

// Keep only the text that can reach an activity label or the chalkboard.
const label = z
  .string()
  .transform((text) => text.slice(0, 500))
  .optional()
  .catch(undefined);
const todoText = z.string().transform((text) => text.slice(0, 40));
const todoStatus = z.enum(['pending', 'in_progress', 'completed']).catch('pending');
const todoSchema = z.object({ content: todoText.catch(''), status: todoStatus });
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
  todos: z.array(todoSchema).optional().catch(undefined),
  // `TaskUpdate` names its task by `taskId`; `deleted` removes it.
  taskId: z.string().optional().catch(undefined),
  subject: todoText.optional().catch(undefined),
  status: z.enum(['pending', 'in_progress', 'completed', 'deleted']).optional().catch(undefined),
});

export type ToolInput = z.infer<typeof toolInputSchema>;

// `TaskCreate` and `TaskGet` answer with the task; a created task gets its id only here.
const taskSchema = z.object({ id: z.string(), subject: todoText, status: todoStatus });
export const toolResponseSchema = z
  .object({
    is_error: z.boolean().optional().catch(undefined),
    interrupted: z.boolean().optional().catch(undefined),
    task: taskSchema.optional().catch(undefined),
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
