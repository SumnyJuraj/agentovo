import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stationFor } from '../client/stations.ts';
import { toolActivity } from '../server/activity.ts';
import { parseHookEvent } from '../shared/hook.ts';

test('toolActivity maps each tool of the spec table to kind, variant and detail', () => {
  const rows: [string, Record<string, unknown>, string, string, string][] = [
    ['Edit', { file_path: '/repo/src/app.ts' }, 'coding', '', 'app.ts'],
    ['NotebookEdit', { notebook_path: 'C:\\work\\plot.ipynb' }, 'coding', '', 'plot.ipynb'],
    ['Write', { file_path: '/repo/docs/guide.md' }, 'coding', 'docs', 'guide.md'],
    ['Read', { file_path: '/repo/README.md' }, 'reading', '', 'README.md'],
    ['Read', { file_path: '/repo/mockup.PNG' }, 'reading', 'image', 'mockup.PNG'],
    ['LSP', { operation: 'hover', filePath: '/repo/src/app.ts' }, 'reading', '', 'app.ts'],
    ['Grep', { pattern: 'TODO', path: '/repo/src' }, 'searching', '', 'TODO'],
    ['ToolSearch', { query: 'notebook' }, 'searching', '', 'notebook'],
    ['Bash', { command: 'ls -la src' }, 'searching', '', 'ls -la src'],
    ['WebSearch', { query: 'zod 4 loose object' }, 'web', 'search', 'zod 4 loose object'],
    ['WebFetch', { url: 'https://nodejs.org/api/test.html' }, 'web', 'fetch', 'nodejs.org'],
    ['web_search', { query: 'sky chart' }, 'web', 'search', 'sky chart'],
    ['web_fetch', { url: 'https://example.com/chart' }, 'web', 'fetch', 'example.com'],
    ['mcp__browser__web_search', { query: 'sky chart' }, 'web', 'search', 'sky chart'],
    ['mcp__browser__web_fetch', { url: 'https://example.com/chart' }, 'web', 'fetch', 'example.com'],
    ['Bash', { command: 'curl -s https://example.com' }, 'web', 'fetch', 'curl -s https://example.com'],
    ['Bash', { command: 'npm test', description: 'Run the tests' }, 'terminal', 'test', 'Run the tests'],
    ['Bash', { command: 'git status' }, 'terminal', 'git', 'git status'],
    ['Bash', { command: 'git push origin main' }, 'terminal', 'push', 'git push origin main'],
    ['Bash', { command: 'vercel deploy --prod' }, 'terminal', 'deploy', 'vercel deploy --prod'],
    ['Bash', { command: 'npx biome check .' }, 'terminal', 'lint', 'npx biome check .'],
    ['Bash', { command: 'psql -c "select 1"' }, 'terminal', 'db', 'psql -c "select 1"'],
    ['Bash', { command: 'cd ml && python3 train.py' }, 'terminal', 'script', 'cd ml && python3 train.py'],
    ['EnterWorktree', {}, 'terminal', 'git', ''],
    ['Bash', { command: 'pnpm add zod' }, 'terminal', 'install', 'pnpm add zod'],
    ['Bash', { command: 'cargo build --release' }, 'terminal', 'build', 'cargo build --release'],
    ['Bash', { command: `echo ${'x'.repeat(120)}\necho done` }, 'terminal', 'run', `echo ${'x'.repeat(85)}`],
    ['BashOutput', {}, 'terminal', 'watch', ''],
    ['KillShell', {}, 'terminal', 'stop', ''],
    ['TodoWrite', {}, 'planning', '', ''],
    ['TaskList', {}, 'planning', 'read', ''],
    ['Skill', { skill: 'code-taste' }, 'magic', '', ''],
    ['mcp__github__create_issue', {}, 'magic', '', 'github'],
    ['SendMessage', { to: 'planner' }, 'mail', '', ''],
    ['Agent', { description: 'Review the diff', subagent_type: 'Explore' }, 'summon', '', 'Review the diff'],
    ['AskUserQuestion', {}, 'asking', 'question', ''],
    ['ExitPlanMode', {}, 'asking', 'plan', ''],
    ['SomeFutureTool', {}, 'thinking', '', ''],
  ];
  for (const [name, input, kind, variant, detail] of rows) {
    const event = parseHookEvent({ session_id: 's1', hook_event_name: 'PreToolUse', tool_input: input });
    assert.equal(event.hook_event_name, 'PreToolUse');
    const activity = toolActivity(name, event.tool_input ?? {}, 7);
    assert.deepEqual(activity, { kind, variant, detail, since: 7 }, `${name} ${JSON.stringify(input)}`);
    if (kind === 'web') assert.equal(stationFor(activity).pose, 'telescope', name);
  }
});
