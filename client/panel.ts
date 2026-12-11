import type { Office } from '../shared/village.ts';
import type { House } from './houses.ts';
import { parseModel } from './model.ts';
import { visualAct } from './rooms.ts';
import { AGENT_NAMES, describe, duration, EFFORT_WORDS } from './words.ts';

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text = '',
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = className;
  e.textContent = text;
  return e;
}

function section(title: string, ...rows: HTMLElement[]): HTMLElement {
  const s = el('section', '');
  s.append(el('h3', '', title), ...rows);
  return s;
}

// A line of what someone does: plain words, then the file, command or query.
function doing(words: string, detail: string): HTMLElement {
  const line = el('div', 'doing', words);
  if (detail) line.append(el('span', 'where', detail));
  return line;
}

const TODO_MARK = { completed: '✓', in_progress: '›', pending: '·' };

function current(o: Office, wall: number): HTMLElement {
  const act = visualAct(o, wall);
  return doing(describe(act), act.kind === 'idle' || act.kind === 'leave' ? '' : act.detail);
}

function history(o: Office): HTMLElement[] {
  return o.history.filter((a) => a.since !== o.activity.since).map((a) => doing(describe(a), a.detail));
}

export function renderPanel(panel: HTMLElement, o: House, wall: number): void {
  const facts: [string, string][] = [
    ['Agent', AGENT_NAMES[o.agent]],
    ['Model', o.model ? parseModel(o.model).label : 'unknown'],
    ['Effort', o.effort ? EFFORT_WORDS[o.effort] : 'not set'],
    ['Runs in', o.desktop ? 'the desktop app' : 'a terminal'],
    ['Running for', duration(wall - o.startedAt)],
    ['Tools used', String(o.tools)],
  ];
  const table = el('dl', 'facts');
  for (const [k, v] of facts) table.append(el('dt', '', k), el('dd', '', v));

  const parts: HTMLElement[] = [
    el('h2', '', o.name),
    el('div', 'folder', o.cwd),
    table,
    section('Now', current(o, wall)),
  ];

  if (o.todos.length) {
    const done = o.todos.filter((t) => t.status === 'completed').length;
    const list = el('ul', 'todos');
    list.append(...o.todos.map((t) => el('li', t.status, `${TODO_MARK[t.status]} ${t.text}`)));
    parts.push(section(`Todos ${done} of ${o.todos.length}`, list));
  }

  const past = history(o);
  if (past.length) parts.push(section('Before that', ...past));

  for (const p of o.partners) {
    const model = parseModel(p.model).label || 'unknown model';
    const effort = p.effort ? `${EFFORT_WORDS[p.effort]} effort` : 'effort not set';
    const rows = history(p);
    parts.push(
      section(
        p.name,
        el('div', 'folder', `${AGENT_NAMES[p.agent]} · ${model} · ${effort}`),
        current(p, wall),
        ...(rows.length ? [el('strong', '', 'Before that'), ...rows] : []),
      ),
    );
  }

  if (o.helpers.length) {
    const rows = o.helpers.map((h) => {
      const row = doing(describe(h.activity), h.activity.detail);
      row.prepend(el('b', '', `${h.type || 'helper'} `));
      return row;
    });
    parts.push(section('Helpers', ...rows));
  }

  panel.replaceChildren(...parts);
}
