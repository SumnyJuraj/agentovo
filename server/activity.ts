import type { Activity, ActivityKind } from '../shared/village.ts';

// Reads only `tool_input` keys that survive the payload trim in `main.ts`.

type Look = [kind: ActivityKind, variant: string];

const toolLooks = new Map<string, Look>([
  ['Edit', ['coding', '']],
  ['MultiEdit', ['coding', '']],
  ['Write', ['coding', '']],
  ['NotebookEdit', ['coding', '']],
  ['Read', ['reading', '']],
  ['LSP', ['reading', '']],
  ['Grep', ['searching', '']],
  ['Glob', ['searching', '']],
  ['ToolSearch', ['searching', '']],
  ['WebSearch', ['web', 'search']],
  ['WebFetch', ['web', 'fetch']],
  ['EnterWorktree', ['terminal', 'git']],
  ['ExitWorktree', ['terminal', 'git']],
  ['BashOutput', ['terminal', 'watch']],
  ['Monitor', ['terminal', 'watch']],
  ['KillShell', ['terminal', 'stop']],
  ['TaskStop', ['terminal', 'stop']],
  ['TodoWrite', ['planning', '']],
  ['TaskCreate', ['planning', '']],
  ['TaskUpdate', ['planning', '']],
  ['EnterPlanMode', ['planning', '']],
  ['TaskList', ['planning', 'read']],
  ['TaskGet', ['planning', 'read']],
  ['Skill', ['magic', '']],
  ['SendMessage', ['mail', '']],
  ['Agent', ['summon', '']],
  ['Task', ['summon', '']],
  ['AskUserQuestion', ['asking', 'question']],
  ['ExitPlanMode', ['asking', 'plan']],
]);

// A program at the start of the command or after `&&`, `;` or a pipe.
const program = (names: string) => new RegExp(`(^|&&|;|\\|)\\s*(${names})(\\s|$)`);

// The first matching class wins, so a test run inside a git command line counts as a test.
const bashLooks: [RegExp, Look][] = [
  [
    /\b(pytest|jest|vitest|mocha|go test|cargo test|node --test|(npm|pnpm|yarn|bun)( run)? test|unittest|phpunit|rspec|ctest|playwright test)\b/,
    ['terminal', 'test'],
  ],
  [program('git|gh'), ['terminal', 'git']],
  [
    /\b(npm|pnpm|yarn|bun) (i|install|add|ci)\b|\bpip3? install\b|\buv (add|sync|pip)\b|\bcargo add\b|\bpoetry (add|install)\b/,
    ['terminal', 'install'],
  ],
  [/\b(build|make|tsc|webpack|gcc|cmake|compile)\b/, ['terminal', 'build']],
  [program('curl|wget'), ['web', 'fetch']],
  [program('ls|cat|find|grep|rg|head|tail|tree'), ['searching', '']],
];

export function toolActivity(name: string, input: Record<string, unknown>, now: number): Activity {
  const [kind, variant] = toolLook(name, input);
  return { kind, variant, detail: toolDetail(name, input), since: now };
}

function toolLook(name: string, input: Record<string, unknown>): Look {
  if (name === 'Bash') {
    const command = text(input.command).toLowerCase();
    return bashLooks.find(([pattern]) => pattern.test(command))?.[1] ?? ['terminal', 'run'];
  }
  if (name.startsWith('mcp__')) return ['magic', ''];
  return toolLooks.get(name) ?? ['thinking', ''];
}

function toolDetail(name: string, input: Record<string, unknown>): string {
  if (name === 'Bash') return line(text(input.description) || text(input.command));
  if (name === 'Grep' || name === 'Glob') return line(text(input.pattern));
  if (name === 'WebSearch' || name === 'ToolSearch') return line(text(input.query));
  if (name === 'WebFetch') return URL.parse(text(input.url))?.host ?? '';
  if (name === 'Agent' || name === 'Task') return line(text(input.description));
  if (name.startsWith('mcp__')) return name.split('__')[1] ?? '';
  const file = text(input.file_path) || text(input.notebook_path);
  return file.split(/[\\/]/).pop() ?? '';
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

// The detail line under an island holds one short line.
function line(value: string): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, 90);
}
