import type { Activity, ActivityKind, Agent } from '../shared/village.ts';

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

const vendorTools = {
  codex: new Map([
    ['shell', 'Bash'],
    ['shell_command', 'Bash'],
    ['exec_command', 'Bash'],
    ['write_stdin', 'BashOutput'],
    ['apply_patch', 'Edit'],
    ['read_file', 'Read'],
    ['list_dir', 'Glob'],
    ['grep_files', 'Grep'],
    ['web_search', 'WebSearch'],
    ['update_plan', 'TodoWrite'],
    ['request_user_input', 'AskUserQuestion'],
    ['spawn_agent', 'Agent'],
    ['send_input', 'SendMessage'],
  ]),
  agy: new Map([
    ['run_command', 'Bash'],
    ['command_status', 'BashOutput'],
    ['send_command_input', 'BashOutput'],
    ['view_file', 'Read'],
    ['read_file', 'Read'],
    ['view_file_outline', 'Read'],
    ['list_dir', 'Glob'],
    ['find_by_name', 'Glob'],
    ['write_to_file', 'Write'],
    ['replace_file_content', 'Edit'],
    ['multi_replace_file_content', 'MultiEdit'],
    ['grep_search', 'Grep'],
    ['search_web', 'WebSearch'],
    ['read_url', 'WebFetch'],
    ['read_url_content', 'WebFetch'],
    ['task_boundary', 'TaskUpdate'],
    ['invoke_subagent', 'Agent'],
    ['call_mcp_tool', 'Skill'],
  ]),
};

// A program at the start of the command or after `&&`, `;` or a pipe.
const program = (names: string) => new RegExp(`(^|&&|;|\\|)\\s*(${names})(\\s|$)`);

// The first matching class wins, so a test run inside a git command line counts as a test.
const bashLooks: [RegExp, Look][] = [
  [
    /\b(pytest|jest|vitest|mocha|go test|cargo test|node --test|(npm|pnpm|yarn|bun)( run)? test|unittest|phpunit|rspec|ctest|playwright test)\b/,
    ['terminal', 'test'],
  ],
  [/\bgit push\b|\bgh pr create\b/, ['terminal', 'push']],
  [program('git|gh'), ['terminal', 'git']],
  [
    /\b(npm|pnpm|yarn|bun) (i|install|add|ci)\b|\bpip3? install\b|\buv (add|sync|pip)\b|\bcargo add\b|\bpoetry (add|install)\b|\bbrew install\b/,
    ['terminal', 'install'],
  ],
  [
    /\b(vercel|netlify|fly) deploy\b|\bkubectl (apply|rollout)\b|\bhelm (install|upgrade)\b|\bdocker push\b|\bterraform apply\b|\bdeploy\b/,
    ['terminal', 'deploy'],
  ],
  [
    /\b(eslint|prettier|ruff|black|flake8|mypy|pyright|basedpyright|clippy|rustfmt|gofmt|biome|stylelint)\b|\b(npm|pnpm|yarn) (run )?(lint|format)\b/,
    ['terminal', 'lint'],
  ],
  [/\b(build|make|tsc|webpack|gcc|cmake|compile)\b/, ['terminal', 'build']],
  [/\b(psql|sqlite3|mysql|mongosh|redis-cli|prisma|alembic|duckdb)\b|\bmigrat/, ['terminal', 'db']],
  [program('curl|wget'), ['web', 'fetch']],
  [program('ls|cat|find|grep|rg|head|tail|tree'), ['searching', '']],
  [/(^|&&|;|\|)\s*(python3?|node|deno|bun|ruby|java|uv run|go run|cargo run|\.\/)/, ['terminal', 'script']],
];

// Prose an agent edits, and files it looks at rather than reads.
const docFile = /\.(md|mdx|txt|rst|tex|adoc|org)$/i;
const imageFile = /\.(png|jpe?g|gif|webp|svg|bmp|ico|pdf)$/i;

export function toolActivity(
  name: string,
  input: Record<string, unknown>,
  now: number,
  agent: Agent = 'claude',
): Activity {
  const mapped = agent === 'claude' ? name : (vendorTools[agent].get(name) ?? name);
  const tool = canonicalToolName(mapped);
  const [kind, variant] = toolLook(tool, input);
  return { kind, variant, detail: toolDetail(tool, input), since: now };
}

function canonicalToolName(name: string): string {
  const operation = name.startsWith('mcp__') ? name.split('__').at(-1) : name;
  if (operation === 'web_search') return 'WebSearch';
  if (operation === 'web_fetch') return 'WebFetch';
  return name;
}

function toolLook(name: string, input: Record<string, unknown>): Look {
  if (name === 'Bash') {
    const command = text(input.command).toLowerCase();
    return bashLooks.find(([pattern]) => pattern.test(command))?.[1] ?? ['terminal', 'run'];
  }
  if (name.startsWith('mcp__')) return ['magic', ''];
  const file = text(input.file_path) || text(input.path);
  if ((name === 'Edit' || name === 'MultiEdit' || name === 'Write') && docFile.test(file)) return ['coding', 'docs'];
  if (name === 'Read' && imageFile.test(file)) return ['reading', 'image'];
  return toolLooks.get(name) ?? ['thinking', ''];
}

function toolDetail(name: string, input: Record<string, unknown>): string {
  if (name === 'Bash') return line(text(input.description) || text(input.command));
  if (name === 'Grep' || name === 'Glob') return line(text(input.pattern));
  if (name === 'WebSearch' || name === 'ToolSearch') return line(text(input.query));
  if (name === 'WebFetch') return URL.parse(text(input.url))?.host ?? '';
  if (name === 'Agent' || name === 'Task') return line(text(input.description));
  if (name.startsWith('mcp__')) return name.split('__')[1] ?? '';
  const file = text(input.file_path) || text(input.notebook_path) || text(input.filePath) || text(input.path);
  return file.split(/[\\/]/).pop() ?? '';
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

// The detail line under an island holds one short line.
function line(value: string): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, 90);
}
