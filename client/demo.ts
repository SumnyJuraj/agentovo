import type { Activity, ActivityKind, Effort, Helper, Office, Todo } from '../shared/village.ts';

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

// What helpers do: tools and the thinking between them.
const HELPER_KINDS: ActivityKind[] = ['coding', 'reading', 'searching', 'web', 'terminal'];
const HELPER_STEPS: Step[] = [...STEPS.filter(([kind]) => HELPER_KINDS.includes(kind)), ['thinking', '', '']];
const HELPER_TYPES = ['Explore', 'general-purpose', 'Plan'];

const TODOS = [
  'Design the schema',
  'Add the API endpoint',
  'Write the tests',
  'Fix the cart',
  'Update the README',
  'Deploy to staging',
];

// `helpers` come and go between that count and one more; the main character of a `resting` office stays idle.
type Seed = {
  name: string;
  model: string;
  effort: Effort | null;
  desktop?: boolean;
  helpers?: number;
  resting?: boolean;
};

const SEEDS: Seed[] = [
  { name: 'shop-frontend', model: 'claude-fable-5-2', effort: 'max' },
  { name: 'ml-pipeline', model: 'claude-opus-5-5', effort: 'high', helpers: 2 },
  { name: 'thesis', model: 'claude-sonnet-5-5', effort: 'medium', desktop: true, helpers: 1, resting: true },
  { name: 'api-server', model: 'claude-haiku-5-5', effort: 'low' },
  { name: 'docs-site', model: 'claude-mythos-1', effort: 'xhigh' },
  { name: 'mobile-app', model: 'claude-opus-4-7', effort: null },
  { name: 'infra', model: 'claude-sonnet-4-6', effort: 'high' },
  { name: 'design-system', model: 'claude-3-5-haiku-20241022', effort: 'medium', resting: true },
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

const IDLE: Step = ['idle', '', ''];

// Next change per office key and helper id, in Date.now() ms.
const next = new Map<string, number>();
let helperCount = 0;

function helper(type: string, wall: number): Helper {
  helperCount += 1;
  next.set(`helper${helperCount}`, wall + 2000 + Math.random() * 3000);
  return {
    id: `helper${helperCount}`,
    type,
    activity: activity(pick(HELPER_STEPS, helperCount), wall),
    errorAt: 0,
  };
}

// Each helper moves on to another tool every few seconds; the office's count of helpers goes up or down by one.
function tickHelpers(o: Office, seed: Seed, wall: number): Helper[] {
  const base = seed.helpers ?? 0;
  let helpers = o.helpers.map((h) => {
    if (wall < (next.get(h.id) ?? 0)) return h;
    next.set(h.id, wall + 2500 + Math.random() * 3000);
    const a = activity(pick(HELPER_STEPS, Math.floor(Math.random() * HELPER_STEPS.length)), wall);
    return { ...h, activity: a, errorAt: Math.random() < 0.1 ? wall : h.errorAt };
  });
  const due = `${o.key}:team`;
  if (base > 0 && !seed.resting && wall >= (next.get(due) ?? 0)) {
    next.set(due, wall + 6000 + Math.random() * 4000);
    const drop = Math.floor(Math.random() * helpers.length);
    if (helpers.length > base) helpers = helpers.filter((_, i) => i !== drop);
    else helpers = [...helpers, helper(pick(HELPER_TYPES, helperCount), wall)];
  }
  return helpers.some((h, i) => h !== o.helpers[i]) || helpers.length !== o.helpers.length ? helpers : o.helpers;
}

export function createDemo(wall: number): Office[] {
  return SEEDS.map((seed, i) => {
    const key = `demo:${seed.name}`;
    next.set(key, wall + 1500 + i * 900);
    const a = activity(seed.resting ? IDLE : pick(STEPS, i * 5), wall);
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
      helpers: Array.from({ length: seed.helpers ?? 0 }, (_, h) => helper(pick(HELPER_TYPES, h), wall)),
      history: [a],
      leaving: false,
      tools: 12 + i * 9,
    };
  });
}

// Moves each office on to a random activity every few seconds. Returns the same array when nothing changed.
export function tickDemo(offices: Office[], wall: number): Office[] {
  let changed = false;
  // Demo offices keep the order of SEEDS.
  const out = offices.map((o, i) => {
    const seed = pick(SEEDS, i);
    const helpers = tickHelpers(o, seed, wall);
    if (seed.resting || wall < (next.get(o.key) ?? 0)) {
      if (helpers === o.helpers) return o;
      changed = true;
      return { ...o, helpers };
    }
    next.set(o.key, wall + 2600 + Math.random() * 3500);
    changed = true;
    const step = pick(STEPS, Math.floor(Math.random() * STEPS.length));
    const a = activity(step, wall);
    return {
      ...o,
      helpers,
      activity: a,
      errorAt: Math.random() < 0.08 ? wall : o.errorAt,
      todos: step[0] === 'planning' ? todosAt(Math.floor(Math.random() * 4)) : o.todos,
      history: [a, ...o.history].slice(0, 4),
      tools: o.tools + 1,
    };
  });
  return changed ? out : offices;
}
