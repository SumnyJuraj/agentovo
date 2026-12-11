import type { ToolInput } from '../shared/hook.ts';
import { baseName } from '../shared/path.ts';
import type { Activity, ActivityLook, Agent } from '../shared/village.ts';

const toolLooks = new Map<string, ActivityLook>([
  ['Edit', { kind: 'coding', variant: '' }],
  ['MultiEdit', { kind: 'coding', variant: '' }],
  ['Write', { kind: 'coding', variant: '' }],
  ['NotebookEdit', { kind: 'coding', variant: '' }],
  ['Read', { kind: 'reading', variant: '' }],
  ['LSP', { kind: 'reading', variant: '' }],
  ['Grep', { kind: 'searching', variant: '' }],
  ['Glob', { kind: 'searching', variant: '' }],
  ['ToolSearch', { kind: 'searching', variant: '' }],
  ['WebSearch', { kind: 'web', variant: 'search' }],
  ['WebFetch', { kind: 'web', variant: 'fetch' }],
  ['EnterWorktree', { kind: 'terminal', variant: 'git' }],
  ['ExitWorktree', { kind: 'terminal', variant: 'git' }],
  ['BashOutput', { kind: 'terminal', variant: 'watch' }],
  ['Monitor', { kind: 'terminal', variant: 'watch' }],
  ['KillShell', { kind: 'terminal', variant: 'stop' }],
  ['TaskStop', { kind: 'terminal', variant: 'stop' }],
  ['TodoWrite', { kind: 'planning', variant: '' }],
  ['TaskCreate', { kind: 'planning', variant: '' }],
  ['TaskUpdate', { kind: 'planning', variant: '' }],
  ['EnterPlanMode', { kind: 'planning', variant: '' }],
  ['TaskList', { kind: 'planning', variant: 'read' }],
  ['TaskGet', { kind: 'planning', variant: 'read' }],
  ['Skill', { kind: 'magic', variant: '' }],
  ['SendMessage', { kind: 'mail', variant: '' }],
  ['Agent', { kind: 'summon', variant: '' }],
  ['Task', { kind: 'summon', variant: '' }],
  ['AskUserQuestion', { kind: 'asking', variant: 'question' }],
  ['ExitPlanMode', { kind: 'asking', variant: 'plan' }],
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
const bashLooks: [RegExp, ActivityLook][] = [
  [
    /\b(pytest|jest|vitest|mocha|go test|cargo test|node --test|(npm|pnpm|yarn|bun)( run)? test|unittest|phpunit|rspec|ctest|playwright test)\b/,
    { kind: 'terminal', variant: 'test' },
  ],
  [/\bgit push\b|\bgh pr create\b/, { kind: 'terminal', variant: 'push' }],
  [program('git|gh'), { kind: 'terminal', variant: 'git' }],
  [
    /\b(npm|pnpm|yarn|bun) (i|install|add|ci)\b|\bpip3? install\b|\buv (add|sync|pip)\b|\bcargo add\b|\bpoetry (add|install)\b|\bbrew install\b/,
    { kind: 'terminal', variant: 'install' },
  ],
  [
    /\b(vercel|netlify|fly) deploy\b|\bkubectl (apply|rollout)\b|\bhelm (install|upgrade)\b|\bdocker push\b|\bterraform apply\b|\bdeploy\b/,
    { kind: 'terminal', variant: 'deploy' },
  ],
  [
    /\b(eslint|prettier|ruff|black|flake8|mypy|pyright|basedpyright|clippy|rustfmt|gofmt|biome|stylelint)\b|\b(npm|pnpm|yarn) (run )?(lint|format)\b/,
    { kind: 'terminal', variant: 'lint' },
  ],
  [/\b(build|make|tsc|webpack|gcc|cmake|compile)\b/, { kind: 'terminal', variant: 'build' }],
  [/\b(psql|sqlite3|mysql|mongosh|redis-cli|prisma|alembic|duckdb)\b|\bmigrat/, { kind: 'terminal', variant: 'db' }],
  [program('curl|wget'), { kind: 'web', variant: 'fetch' }],
  [program('ls|cat|find|grep|rg|head|tail|tree'), { kind: 'searching', variant: '' }],
  [
    /(^|&&|;|\|)\s*(python3?|node|deno|bun|ruby|java|uv run|go run|cargo run|\.\/)/,
    { kind: 'terminal', variant: 'script' },
  ],
];

const docFile = /\.(md|mdx|txt|rst|tex|adoc|org)$/i;
const imageFile = /\.(png|jpe?g|gif|webp|svg|bmp|ico|pdf)$/i;

export function toolActivity(name: string, input: ToolInput, now: number, agent: Agent = 'claude'): Activity {
  const mapped = agent === 'claude' ? name : (vendorTools[agent].get(name) ?? name);
  const tool = canonicalToolName(mapped);
  return { ...toolLook(tool, input), detail: toolDetail(tool, input), since: now };
}

function canonicalToolName(name: string): string {
  const operation = name.startsWith('mcp__') ? name.split('__').at(-1) : name;
  if (operation === 'web_search') return 'WebSearch';
  if (operation === 'web_fetch') return 'WebFetch';
  return name;
}

function toolLook(name: string, input: ToolInput): ActivityLook {
  if (name === 'Bash') {
    const command = (input.command ?? '').toLowerCase();
    return bashLooks.find(([pattern]) => pattern.test(command))?.[1] ?? { kind: 'terminal', variant: 'run' };
  }
  if (name.startsWith('mcp__')) return { kind: 'magic', variant: '' };
  const file = (input.file_path ?? '') || (input.path ?? '');
  if ((name === 'Edit' || name === 'MultiEdit' || name === 'Write') && docFile.test(file))
    return { kind: 'coding', variant: 'docs' };
  if (name === 'Read' && imageFile.test(file)) return { kind: 'reading', variant: 'image' };
  return toolLooks.get(name) ?? { kind: 'thinking', variant: '' };
}

function toolDetail(name: string, input: ToolInput): string {
  if (name === 'Bash') return line((input.description ?? '') || (input.command ?? ''));
  if (name === 'Grep' || name === 'Glob') return line(input.pattern ?? '');
  if (name === 'WebSearch' || name === 'ToolSearch') return line(input.query ?? '');
  if (name === 'WebFetch') return URL.parse(input.url ?? '')?.host ?? '';
  if (name === 'Agent' || name === 'Task') return line(input.description ?? '');
  if (name.startsWith('mcp__')) return name.split('__')[1] ?? '';
  const file = (input.file_path ?? '') || (input.notebook_path ?? '') || (input.filePath ?? '') || (input.path ?? '');
  return baseName(file);
}

// The detail line under an island holds one short line.
function line(value: string): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, 90);
}
