import { z } from 'zod';
import { type HookEvent, parseHookEvent } from './hook.ts';

const nullableText = z
  .string()
  .nullish()
  .transform((value) => value ?? undefined);
const args = z.record(z.string(), z.unknown());

const codexSchema = z.object({
  session_id: z.string().min(1),
  hook_event_name: z.string(),
  cwd: nullableText,
  transcript_path: nullableText,
  agent_id: nullableText,
  agent_type: nullableText,
  model: nullableText,
  source: nullableText,
  reason: nullableText,
  tool_name: nullableText,
  tool_use_id: nullableText,
  tool_input: args.optional().catch(undefined),
  tool_response: z.unknown().optional(),
  success: z.boolean().optional(),
});

export function parseCodexHook(json: unknown): HookEvent {
  const { success, ...event } = codexSchema.parse(json);
  if (success === false) event.tool_response = { is_error: true };
  return parseHookEvent(event);
}

const agySchema = z.object({
  conversationId: z.string().min(1),
  rootConversationId: nullableText,
  hookEventName: z.string(),
  cwd: nullableText,
  transcriptPath: nullableText,
  modelName: nullableText,
  toolCall: z.object({ id: z.string(), name: z.string(), args: args.optional() }).nullish(),
  error: z.string().nullish(),
  terminationReason: nullableText,
});

const mcpArgs = z.object({
  ServerName: z.string().min(1),
  ToolName: z.string().min(1),
  Arguments: args.optional(),
});

function agyToolInput(input: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
  if (!input) return undefined;
  return {
    ...input,
    command: input.CommandLine ?? input.command,
    description: input.Description ?? input.TaskDescription ?? input.description,
    file_path: input.TargetFile ?? input.AbsolutePath ?? input.FilePath ?? input.Path ?? input.file_path,
    pattern: input.Query ?? input.Pattern ?? input.pattern,
    query: input.Query ?? input.query,
    url: input.Url ?? input.URL ?? input.url,
  };
}

function agyEventName(event: z.infer<typeof agySchema>, helper: boolean): string {
  switch (event.hookEventName) {
    case 'PreInvocation':
      return 'UserPromptSubmit';
    case 'SessionStart':
      return helper ? 'SubagentStart' : 'SessionStart';
    case 'Stop':
      if (helper) return 'SubagentStop';
      if (event.terminationReason === 'USER_CANCELED') return 'Interrupt';
      return event.error || event.terminationReason === 'ERROR' ? 'StopFailure' : 'Stop';
    case 'PostToolUse':
      return event.error ? 'PostToolUseFailure' : 'PostToolUse';
    default:
      return event.hookEventName;
  }
}

export function parseAgyHook(json: unknown): HookEvent {
  const event = agySchema.parse(json);
  const root = event.rootConversationId || event.conversationId;
  const helper = root !== event.conversationId;
  const tool = event.toolCall;
  const mcp = tool?.name === 'call_mcp_tool' ? mcpArgs.safeParse(tool.args) : undefined;
  return parseHookEvent({
    session_id: root,
    agent_id: helper ? event.conversationId : undefined,
    hook_event_name: agyEventName(event, helper),
    cwd: event.cwd,
    transcript_path: event.transcriptPath,
    model: event.modelName,
    tool_use_id: tool?.id,
    tool_name: mcp?.success ? `mcp__${mcp.data.ServerName}__${mcp.data.ToolName}` : tool?.name,
    tool_input: mcp?.success ? mcp.data.Arguments : agyToolInput(tool?.args),
  });
}
