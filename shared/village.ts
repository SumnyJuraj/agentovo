// Wire types of the village snapshot that the server sends over SSE.

export type ActivityKind =
  | 'arrive'
  | 'idle'
  | 'thinking'
  | 'coding'
  | 'reading'
  | 'searching'
  | 'web'
  | 'terminal'
  | 'planning'
  | 'magic'
  | 'mail'
  | 'summon'
  | 'asking'
  | 'compact'
  | 'leave';

export type Activity = { kind: ActivityKind; variant: string; detail: string; since: number };

export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export type Todo = { text: string; status: 'pending' | 'in_progress' | 'completed' };

export type Agent = 'claude' | 'codex' | 'agy';

// `type` is a subagent's agent type, or the session name of a Claude Code process nested in the office.
export type Helper = { id: string; agent: Agent; type: string; activity: Activity; errorAt: number };

export type Office = {
  key: string;
  agent: Agent;
  name: string;
  cwd: string;
  // The git project folder (main worktree) the session works in, its own folder outside git; empty when unknown.
  project: string;
  desktop: boolean;
  startedAt: number;
  model: string;
  effort: Effort | null;
  activity: Activity;
  errorAt: number;
  todos: Todo[];
  helpers: Helper[];
  history: Activity[];
  leaving: boolean;
  // Tool calls of the office and its subagents.
  tools: number;
};

export type Village = { now: number; offices: Office[] };
