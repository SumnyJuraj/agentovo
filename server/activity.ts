import type { Activity, ActivityKind } from '../shared/village.ts';

export function toolActivity(name: string, input: Record<string, unknown>, now: number): Activity {
  const detail = toolDetail(name, input);
  let kind: ActivityKind = 'thinking';
  let variant = '';
  if (['Edit', 'MultiEdit', 'Write', 'NotebookEdit'].includes(name)) kind = 'coding';
  else if (['Read', 'LSP'].includes(name)) kind = 'reading';
  else if (['Grep', 'Glob', 'ToolSearch'].includes(name)) kind = 'searching';
  else if (name === 'WebSearch') {
    kind = 'web';
    variant = 'search';
  } else if (name === 'WebFetch') {
    kind = 'web';
    variant = 'fetch';
  } else if (['BashOutput', 'Monitor'].includes(name)) {
    kind = 'terminal';
    variant = 'watch';
  } else if (['KillShell', 'TaskStop'].includes(name)) {
    kind = 'terminal';
    variant = 'stop';
  } else if (['TodoWrite', 'TaskCreate', 'TaskUpdate', 'EnterPlanMode'].includes(name)) kind = 'planning';
  else if (['TaskList', 'TaskGet'].includes(name)) {
    kind = 'planning';
    variant = 'read';
  } else if (name === 'Skill' || name.startsWith('mcp__')) kind = 'magic';
  else if (name === 'SendMessage') kind = 'mail';
  else if (['Agent', 'Task'].includes(name)) kind = 'summon';
  else if (name === 'AskUserQuestion') {
    kind = 'asking';
    variant = 'question';
  } else if (name === 'ExitPlanMode') {
    kind = 'asking';
    variant = 'plan';
  } else if (name === 'EnterWorktree' || name === 'ExitWorktree') {
    kind = 'terminal';
    variant = 'git';
  } else if (name === 'Bash') {
    const command = String(input.command ?? '').trim();
    const executable = command.split(/\s+/)[0]?.split('/').pop()?.toLowerCase() ?? '';
    if (/\b(test|vitest|jest|pytest|cargo test|npm test)\b/i.test(command)) {
      kind = 'terminal';
      variant = 'test';
    } else if (['git', 'gh'].includes(executable)) {
      kind = 'terminal';
      variant = 'git';
    } else if (/\b(npm|pnpm|yarn|bun|pip|uv|cargo)\s+(install|add|i)\b/i.test(command)) {
      kind = 'terminal';
      variant = 'install';
    } else if (/\b(build|compile|tsc|vite build)\b/i.test(command)) {
      kind = 'terminal';
      variant = 'build';
    } else if (/\b(curl|wget)\b/i.test(command)) {
      kind = 'web';
      variant = 'fetch';
    } else if (/\b(ls|cat|find|grep|rg|head|tail|tree)\b/i.test(command)) kind = 'searching';
    else {
      kind = 'terminal';
      variant = 'run';
    }
  }
  return { kind, variant, detail, since: now };
}

function toolDetail(name: string, input: Record<string, unknown>): string {
  const file = input.file_path ?? input.path;
  if (typeof file === 'string') return file.split(/[\\/]/).pop() ?? '';
  if (name === 'Bash') return String(input.description ?? input.command ?? '').slice(0, 90);
  if (name === 'Grep' || name === 'Glob' || name === 'WebSearch')
    return String(input.pattern ?? input.query ?? '').slice(0, 90);
  if (name === 'WebFetch' && typeof input.url === 'string') {
    try {
      return new URL(input.url).host;
    } catch {
      return '';
    }
  }
  if (name.startsWith('mcp__')) return name.split('__')[1] ?? '';
  if (name === 'Agent' || name === 'Task') return String(input.description ?? '').slice(0, 90);
  return '';
}
