import type { House } from './houses.ts';
import { parseModel } from './model.ts';
import type { Act } from './rooms.ts';
import { describe, duration, EFFORT_WORDS } from './words.ts';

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

const TODO_MARK = { completed: '✓', in_progress: '›', pending: '·' } as const;

// Everything known about one office, for the side panel of a zoomed room. `act` is what its character acts out.
export function renderPanel(panel: HTMLElement, o: House, act: Act, wall: number): void {
  const facts: [string, string][] = [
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
    section('Now', doing(describe(act), act.kind === 'idle' ? '' : o.activity.detail)),
  ];

  if (o.todos.length) {
    const done = o.todos.filter((t) => t.status === 'completed').length;
    const list = el('ul', 'todos');
    list.append(...o.todos.map((t) => el('li', t.status, `${TODO_MARK[t.status]} ${t.text}`)));
    parts.push(section(`Todos ${done} of ${o.todos.length}`, list));
  }

  const past = o.history.filter((a) => a.since !== o.activity.since);
  if (past.length) parts.push(section('Before that', ...past.map((a) => doing(describe(a), a.detail))));

  if (o.partners.length) {
    const rows = o.partners.map((p) => {
      const row = doing(describe(p.activity), p.activity.kind === 'idle' ? '' : p.activity.detail);
      row.prepend(el('b', '', `${p.name} `));
      return row;
    });
    parts.push(section('Other sessions here', ...rows));
  }

  if (o.helpers.length) {
    const rows = o.helpers.map((h) => {
      const row = doing(describe(h.activity), h.activity.detail);
      row.prepend(el('b', '', `${h.type || 'helper'} `));
      return row;
    });
    parts.push(section('Little Claudes', ...rows));
  }

  panel.replaceChildren(...parts);
}
