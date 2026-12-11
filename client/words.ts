import type { ActivityKind, Agent, Effort } from '../shared/village.ts';
import type { VisualAct, VisualKey } from './rooms.ts';

export const AGENT_NAMES: Record<Agent, string> = { claude: 'Claude', codex: 'Codex', agy: 'Antigravity' };

// Plain words for what an agent does, for the line under its island and the zoom panel.
const WORDS = new Map<string, string>(
  Object.entries({
    arrive: 'arriving',
    idle: 'asleep',
    'idle/lounge': 'waiting for the first task',
    'idle/rest': 'waiting for input',
    'idle/celebrate': 'done',
    'idle/error': 'stopped on an error',
    thinking: 'thinking',
    'thinking/prompt': 'got a task from you',
    coding: 'editing code',
    'coding/docs': 'writing docs',
    reading: 'reading a file',
    'reading/image': 'looking at an image',
    searching: 'searching the code',
    'web/search': 'researching the web',
    'web/fetch': 'reading a web page',
    terminal: 'typing commands',
    'terminal/test': 'running tests',
    'terminal/git': 'working with git',
    'terminal/push': 'pushing to git',
    'terminal/install': 'installing packages',
    'terminal/deploy': 'deploying',
    'terminal/lint': 'tidying code',
    'terminal/build': 'building the project',
    'terminal/db': 'working with the database',
    'terminal/script': 'running a script',
    'terminal/watch': 'watching a background job',
    'terminal/stop': 'stopping a process',
    planning: 'planning tasks',
    'planning/read': 'reading the task list',
    magic: 'using a skill or tool',
    mail: 'messaging another agent',
    summon: 'calling a helper',
    asking: 'asking you a question',
    'asking/plan': 'wants the plan approved',
    'asking/permission': 'asking for your permission',
    compact: 'tidying its memory',
    leave: 'heading home',
  } satisfies Partial<Record<ActivityKind | VisualKey, string>>),
);

export function describe(a: VisualAct): string {
  return WORDS.get(`${a.kind}/${a.variant}`) ?? WORDS.get(a.kind) ?? a.kind;
}

export const EFFORT_WORDS: Record<Effort, string> = {
  low: 'low',
  medium: 'medium',
  high: 'high',
  xhigh: 'extra high',
  max: 'max',
};

export function duration(ms: number): string {
  const m = Math.floor(ms / 60000);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}
