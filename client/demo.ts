import type { Activity, ActivityKind, Effort, Office, Todo } from '../shared/village.ts';

// Invented offices for the empty village and for measuring frame time.

type Step = [ActivityKind, string, string];

const STEPS: Step[] = [
  ['coding', 'edit', 'Cart.tsx'],
  ['coding', 'write', 'format.ts'],
  ['reading', '', 'README.md'],
  ['searching', 'grep', 'useEffect\\('],
  ['web', 'search', 'server-sent events in node'],
  ['web', 'fetch', 'developer.mozilla.org'],
  ['terminal', 'test', 'Run the unit tests'],
  ['terminal', 'git', 'Commit the cart fix'],
  ['terminal', 'install', 'npm install zod'],
  ['terminal', 'build', 'Build the project'],
  ['terminal', 'run', 'Start the dev server'],
  ['planning', '', ''],
  ['magic', '', 'github'],
  ['mail', '', 'tester'],
  ['summon', '', 'Explore the API routes'],
  ['asking', 'question', 'Which database should I use?'],
  ['asking', 'permission', 'Bash: rm -rf dist'],
  ['thinking', 'prompt', ''],
  ['thinking', '', ''],
  ['compact', '', ''],
  ['idle', '', ''],
];

const TODOS = [
  'Design the schema',
  'Add the API endpoint',
  'Write the tests',
  'Fix the cart',
  'Update the README',
  'Deploy to staging',
];

type Seed = { name: string; model: string; effort: Effort | null; desktop?: boolean; helpers?: number };

const SEEDS: Seed[] = [
  { name: 'shop-frontend', model: 'claude-fable-5-2', effort: 'max' },
  { name: 'ml-pipeline', model: 'claude-opus-5-5', effort: 'high', helpers: 2 },
  { name: 'thesis', model: 'claude-sonnet-5-5', effort: 'medium', desktop: true },
  { name: 'api-server', model: 'claude-haiku-5-5', effort: 'low' },
  { name: 'docs-site', model: 'claude-mythos-1', effort: 'xhigh' },
  { name: 'mobile-app', model: 'claude-opus-4-7', effort: null },
  { name: 'infra', model: 'claude-sonnet-4-6', effort: 'high' },
  { name: 'design-system', model: 'claude-3-5-haiku-20241022', effort: 'medium' },
];

const pick = <T>(list: T[], i: number): T => {
  const v = list[((i % list.length) + list.length) % list.length];
  if (v === undefined) throw new Error('empty list');
  return v;
};

function activity([kind, variant, detail]: Step, since: number): Activity {
  return { kind, variant, detail, since };
}

function todosAt(done: number): Todo[] {
  return TODOS.map((text, i) => ({ text, status: i < done ? 'completed' : i === done ? 'in_progress' : 'pending' }));
}

// Next change per office key, in Date.now() ms.
const next = new Map<string, number>();

export function createDemo(wall: number): Office[] {
  return SEEDS.map((seed, i) => {
    const key = `demo:${seed.name}`;
    next.set(key, wall + 1500 + i * 900);
    const a = activity(pick(STEPS, i * 5), wall);
    return {
      key,
      name: seed.name,
      cwd: `~/projects/${seed.name}`,
      desktop: seed.desktop === true,
      startedAt: wall - (i + 1) * 730000,
      model: seed.model,
      effort: seed.effort,
      activity: a,
      errorAt: 0,
      todos: i % 3 === 0 ? todosAt(i % 4) : [],
      helpers: Array.from({ length: seed.helpers ?? 0 }, (_, h) => ({
        id: `${key}:helper${h}`,
        type: h === 0 ? 'Explore' : 'general-purpose',
        activity: activity(pick(STEPS, h + 2), wall),
        errorAt: 0,
      })),
      history: [a],
      leaving: false,
    };
  });
}

// Moves each office on to a random activity every few seconds. Returns the same array when nothing changed.
export function tickDemo(offices: Office[], wall: number): Office[] {
  let changed = false;
  const out = offices.map((o) => {
    const due = next.get(o.key) ?? 0;
    if (wall < due) return o;
    next.set(o.key, wall + 2600 + Math.random() * 3500);
    changed = true;
    const step = pick(STEPS, Math.floor(Math.random() * STEPS.length));
    const a = activity(step, wall);
    return {
      ...o,
      activity: a,
      errorAt: Math.random() < 0.08 ? wall : o.errorAt,
      todos: step[0] === 'planning' ? todosAt(Math.floor(Math.random() * 4)) : o.todos,
      history: [a, ...o.history].slice(0, 4),
    };
  });
  return changed ? out : offices;
}
