import { z } from 'zod';

const activityLookSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal(['arrive', 'searching', 'magic', 'mail', 'summon', 'compact', 'leave']),
    variant: z.literal(''),
  }),
  z.object({ kind: z.literal('idle'), variant: z.literal(['', 'done', 'error']) }),
  z.object({ kind: z.literal('thinking'), variant: z.literal(['', 'prompt']) }),
  z.object({ kind: z.literal('coding'), variant: z.literal(['', 'docs']) }),
  z.object({ kind: z.literal('reading'), variant: z.literal(['', 'image']) }),
  z.object({ kind: z.literal('web'), variant: z.literal(['search', 'fetch']) }),
  z.object({
    kind: z.literal('terminal'),
    variant: z.literal([
      'run',
      'test',
      'git',
      'push',
      'install',
      'deploy',
      'lint',
      'build',
      'db',
      'script',
      'watch',
      'stop',
    ]),
  }),
  z.object({ kind: z.literal('planning'), variant: z.literal(['', 'read']) }),
  z.object({ kind: z.literal('asking'), variant: z.literal(['question', 'plan', 'permission']) }),
]);

const activitySchema = z.intersection(activityLookSchema, z.object({ detail: z.string(), since: z.number() }));
export type ActivityLook = z.infer<typeof activityLookSchema>;
export type ActivityKind = ActivityLook['kind'];
export type Activity = z.infer<typeof activitySchema>;

export const effortSchema = z.enum(['low', 'medium', 'high', 'xhigh', 'max']);
export type Effort = z.infer<typeof effortSchema>;

const todoSchema = z.object({ text: z.string(), status: z.enum(['pending', 'in_progress', 'completed']) });
export type Todo = z.infer<typeof todoSchema>;

const agentSchema = z.enum(['claude', 'codex', 'agy']);
export type Agent = z.infer<typeof agentSchema>;

// `type` is a subagent's agent type, or the session name of a Claude Code process nested in the office.
const helperSchema = z.object({
  id: z.string(),
  agent: agentSchema,
  type: z.string(),
  activity: activitySchema,
  errorAt: z.number().nullable(),
});
export type Helper = z.infer<typeof helperSchema>;

const officeSchema = z.object({
  key: z.string(),
  agent: agentSchema,
  name: z.string(),
  cwd: z.string(),
  // The main worktree's folder, the session's own folder outside git, or empty when unknown.
  project: z.string(),
  desktop: z.boolean(),
  startedAt: z.number(),
  model: z.string(),
  effort: effortSchema.nullable(),
  activity: activitySchema,
  errorAt: z.number().nullable(),
  todos: z.array(todoSchema),
  helpers: z.array(helperSchema),
  history: z.array(activitySchema),
  leaving: z.boolean(),
  // Tool calls of the office and its subagents.
  tools: z.number(),
});
export type Office = z.infer<typeof officeSchema>;

export const villageSchema = z.object({ offices: z.array(officeSchema) });
export type Village = z.infer<typeof villageSchema>;
