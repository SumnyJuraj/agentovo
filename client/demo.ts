import type { Activity, ActivityKind, ActivityLook, Agent, Effort, Helper, Office, Todo } from '../shared/village.ts';

// Invented offices for the empty village.

type Step = ActivityLook & { detail: string };

// Every kind and variant, in the order each office walks through them.
const STEPS: Step[] = [
  { kind: 'coding', variant: '', detail: 'Cart.tsx' },
  { kind: 'coding', variant: 'docs', detail: 'README.md' },
  { kind: 'reading', variant: '', detail: 'routes.ts' },
  { kind: 'reading', variant: 'image', detail: 'mockup.png' },
  { kind: 'searching', variant: '', detail: 'useEffect\\(' },
  { kind: 'web', variant: 'search', detail: 'server-sent events in node' },
  { kind: 'web', variant: 'fetch', detail: 'developer.mozilla.org' },
  { kind: 'terminal', variant: 'test', detail: 'npm test' },
  { kind: 'terminal', variant: 'git', detail: 'git commit -m "fix cart"' },
  { kind: 'terminal', variant: 'push', detail: 'git push' },
  { kind: 'terminal', variant: 'install', detail: 'npm install zod' },
  { kind: 'terminal', variant: 'deploy', detail: 'vercel deploy' },
  { kind: 'terminal', variant: 'lint', detail: 'ruff check .' },
  { kind: 'terminal', variant: 'build', detail: 'npm run build' },
  { kind: 'terminal', variant: 'db', detail: 'psql -c "select 1"' },
  { kind: 'terminal', variant: 'script', detail: 'python train.py' },
  { kind: 'terminal', variant: 'run', detail: 'npm run dev' },
  { kind: 'terminal', variant: 'watch', detail: 'Training the model' },
  { kind: 'terminal', variant: 'stop', detail: '' },
  { kind: 'planning', variant: '', detail: '' },
  { kind: 'planning', variant: 'read', detail: '' },
  { kind: 'magic', variant: '', detail: 'github' },
  { kind: 'mail', variant: '', detail: 'tester' },
  { kind: 'summon', variant: '', detail: 'Explore the API routes' },
  { kind: 'asking', variant: 'question', detail: '' },
  { kind: 'asking', variant: 'plan', detail: '' },
  { kind: 'asking', variant: 'permission', detail: 'rm -rf dist' },
  { kind: 'thinking', variant: 'prompt', detail: '' },
  { kind: 'thinking', variant: '', detail: '' },
  { kind: 'compact', variant: '', detail: '' },
  { kind: 'idle', variant: 'done', detail: '' },
  { kind: 'arrive', variant: '', detail: '' },
  { kind: 'idle', variant: 'error', detail: '' },
];

// What helpers do: tools and the thinking between them.
const HELPER_KINDS: ActivityKind[] = ['coding', 'reading', 'searching', 'web', 'terminal'];
const HELPER_STEPS: Step[] = [
  ...STEPS.filter(({ kind }) => HELPER_KINDS.includes(kind)),
  { kind: 'thinking', variant: '', detail: '' },
];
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
// Offices with the same `project` share a house when houses are grouped by project.
type Seed = {
  name: string;
  agent?: Agent;
  project?: string;
  model: string;
  effort: Effort | null;
  desktop?: boolean;
  helpers?: number;
  resting?: boolean;
};

const SEEDS: Seed[] = [
  { name: 'shop-frontend', project: 'shop', model: 'claude-fable-5-2', effort: 'max' },
  { name: 'ml-pipeline', model: 'claude-opus-5-5', effort: 'high', helpers: 2 },
  { name: 'thesis', model: 'claude-sonnet-5-5', effort: 'medium', desktop: true, helpers: 1, resting: true },
  { name: 'api-server', project: 'shop', model: 'claude-haiku-5-5', effort: 'low' },
  { name: 'docs-site', agent: 'agy', model: 'gemini-argon', effort: null },
  { name: 'mobile-app', agent: 'codex', model: 'gpt-5.5', effort: 'medium' },
  { name: 'infra', agent: 'codex', model: 'gpt-astra', effort: 'high' },
  { name: 'design-system', agent: 'agy', model: 'gemini-3-pro', effort: null, resting: true },
];

const pick = <T>(list: T[], i: number): T => {
  const v = list[((i % list.length) + list.length) % list.length];
  if (v === undefined) throw new Error('empty list');
  return v;
};

function activity(step: Step, since: number): Activity {
  return { ...step, since };
}

function todosAt(done: number): Todo[] {
  return TODOS.map((text, i) => ({ text, status: i < done ? 'completed' : i === done ? 'in_progress' : 'pending' }));
}

const IDLE: Step = { kind: 'idle', variant: '', detail: '' };

type Demo = { readonly offices: Office[]; tick(wall: number): boolean };

export function createDemo(start: number): Demo {
  // Next change per office and helper, in Date.now() ms.
  const next = new Map<string, number>();
  const stepAt = new Map<string, number>();
  let helperCount = 0;

  function helper(type: string, wall: number): Helper {
    helperCount += 1;
    next.set(`helper${helperCount}`, wall + 2000 + Math.random() * 3000);
    return {
      id: `helper${helperCount}`,
      agent: 'claude',
      type,
      activity: activity(pick(HELPER_STEPS, helperCount), wall),
      errorAt: null,
    };
  }

  // Each helper moves on to another tool every few seconds; the office's count of helpers goes up or down by one.
  function tickHelpers(o: Office, seed: Seed, wall: number): Helper[] {
    const base = seed.helpers ?? 0;
    const helpers = o.helpers.map((h) => {
      if (wall < (next.get(h.id) ?? 0)) return h;
      next.set(h.id, wall + 2500 + Math.random() * 3000);
      const a = activity(pick(HELPER_STEPS, Math.floor(Math.random() * HELPER_STEPS.length)), wall);
      return { ...h, activity: a, errorAt: Math.random() < 0.1 ? wall : h.errorAt };
    });
    const due = `${o.key}:team`;
    if (base > 0 && !seed.resting && wall >= (next.get(due) ?? 0)) {
      next.set(due, wall + 6000 + Math.random() * 4000);
      const drop = Math.floor(Math.random() * helpers.length);
      if (helpers.length > base) {
        const dropped = helpers.splice(drop, 1)[0];
        if (dropped) next.delete(dropped.id);
      } else helpers.push(helper(pick(HELPER_TYPES, helperCount), wall));
    }
    return helpers.some((h, i) => h !== o.helpers[i]) || helpers.length !== o.helpers.length ? helpers : o.helpers;
  }

  function seedOffices(wall: number): Office[] {
    return SEEDS.map((seed, i) => {
      const key = `demo:${seed.name}`;
      next.set(key, wall + 1500 + i * 900);
      stepAt.set(key, i * 4);
      const a = activity(seed.resting ? IDLE : pick(STEPS, i * 4), wall);
      return {
        key,
        agent: seed.agent ?? 'claude',
        name: seed.name,
        cwd: `~/projects/${seed.name}`,
        project: `~/projects/${seed.project ?? seed.name}`,
        desktop: seed.desktop === true,
        startedAt: wall - (i + 1) * 730000,
        model: seed.model,
        effort: seed.effort,
        activity: a,
        errorAt: null,
        todos: i % 3 === 0 ? todosAt(i % 4) : [],
        helpers: Array.from({ length: seed.helpers ?? 0 }, (_, h) => helper(pick(HELPER_TYPES, h), wall)),
        history: [a],
        leaving: false,
        tools: 12 + i * 9,
      };
    });
  }

  function tickDemo(offices: Office[], wall: number): Office[] {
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
      const at = (stepAt.get(o.key) ?? 0) + 1;
      stepAt.set(o.key, at);
      const step = pick(STEPS, at);
      const a = activity(step, wall);
      return {
        ...o,
        helpers,
        activity: a,
        errorAt: Math.random() < 0.08 || (step.kind === 'idle' && step.variant === 'error') ? wall : o.errorAt,
        todos: step.kind === 'planning' ? todosAt(Math.floor(Math.random() * 4)) : o.todos,
        history: [a, ...o.history].slice(0, 4),
        tools: o.tools + 1,
      };
    });
    return changed ? out : offices;
  }

  let offices = seedOffices(start);
  return {
    get offices() {
      return offices;
    },
    tick(wall) {
      const next = tickDemo(offices, wall);
      if (next === offices) return false;
      offices = next;
      return true;
    },
  };
}
