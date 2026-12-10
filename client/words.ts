import type { Activity, ActivityKind, Effort } from '../shared/village.ts';

// Plain words for what an agent does, for the line under its island and the zoom panel.
const WORDS: Record<string, string> = {
  arrive: 'arriving',
  idle: 'resting',
  'idle/error': 'stopped on an error',
  thinking: 'thinking',
  'thinking/prompt': 'reading your prompt',
  coding: 'writing code',
  reading: 'reading',
  searching: 'searching the code',
  'web/search': 'searching the web',
  'web/fetch': 'reading a web page',
  terminal: 'running a command',
  'terminal/test': 'running tests',
  'terminal/git': 'using git',
  'terminal/install': 'installing packages',
  'terminal/build': 'building',
  'terminal/watch': 'watching a command',
  'terminal/stop': 'stopping a command',
  planning: 'planning',
  'planning/read': 'reading the plan',
  magic: 'using a skill or tool',
  mail: 'sending a message',
  summon: 'starting a helper',
  asking: 'has a question',
  'asking/plan': 'wants the plan approved',
  'asking/permission': 'needs your permission',
  compact: 'tidying its memory',
  leave: 'leaving',
};

const SLEEP_MS = 40000;

// An idle character falls asleep in the armchair a while after it stopped.
export const isAsleep = (kind: ActivityKind, since: number, wall: number): boolean =>
  kind === 'idle' && wall - since > SLEEP_MS;

export function describe(a: Pick<Activity, 'kind' | 'variant'>, asleep = false): string {
  if (asleep && a.variant === '') return 'asleep';
  return WORDS[`${a.kind}/${a.variant}`] ?? WORDS[a.kind] ?? a.kind;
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
