import { z } from 'zod';

// One loose schema for every hook event: unknown events and fields pass through, so newer Claude Code versions stay valid.
const hookEventSchema = z.looseObject({
  session_id: z.string(),
  hook_event_name: z.string(),
  cwd: z.string().optional(),
  transcript_path: z.string().optional(),
  agent_id: z.string().optional(),
  agent_type: z.string().optional(),
  effort: z.looseObject({ level: z.string() }).optional(),
  tool_name: z.string().optional(),
  tool_input: z.record(z.string(), z.unknown()).optional(),
  tool_use_id: z.string().optional(),
  tool_response: z.unknown().optional(),
  source: z.string().optional(),
  reason: z.string().optional(),
  model: z.string().optional(),
  session_title: z.string().optional(),
  to_model: z.string().optional(),
  notification_type: z.string().optional(),
  message: z.string().optional(),
  error: z.unknown().optional(),
});

export type HookEvent = z.infer<typeof hookEventSchema>;

export function parseHookEvent(json: unknown): HookEvent {
  return hookEventSchema.parse(json);
}
