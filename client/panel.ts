import type { Office } from '../shared/village.ts';
import { el } from './dom.ts';
import type { House } from './houses.ts';
import { parseModel } from './model.ts';
import { compareActivities, type VisualActivity, visualAct } from './rooms.ts';
import type { WallMs } from './time.ts';
import { AGENT_NAMES, describe, duration, EFFORT_WORDS } from './words.ts';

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

function current(act: VisualActivity): HTMLElement {
  return doing(describe(act), act.kind === 'idle' || act.kind === 'leave' ? '' : act.detail);
}

function history(o: Office): HTMLElement[] {
  return o.history.filter((a) => a.since !== o.activity.since).map((a) => doing(describe(a), a.detail));
}

type Fact = [label: string, value: string];

function facts(rows: Fact[]): HTMLElement {
  const table = el('dl', 'facts');
  for (const [k, v] of rows) table.append(el('dt', '', k), el('dd', '', v));
  return table;
}

function runtimeFacts(o: Office, wall: WallMs): Fact[] {
  return [
    ['Runs in', o.desktop ? 'the desktop app' : 'a terminal'],
    ['Running for', duration(wall - o.startedAt)],
  ];
}

function sessionList(house: House, wall: WallMs): HTMLElement {
  const list = el('ul', 'sessions');
  const sessions = [house.lead, ...house.partners].map((office) => ({ office, act: visualAct(office, wall) }));
  sessions.sort(
    (a, b) =>
      compareActivities(a.act, b.act) ||
      a.office.startedAt - b.office.startedAt ||
      a.office.key.localeCompare(b.office.key),
  );
  for (const { office, act } of sessions) {
    const row = el('li', 'session');
    const model = parseModel(office.model).label || 'Unknown model';
    const rows = runtimeFacts(office, wall);
    if (office.effort) rows.unshift(['Effort', EFFORT_WORDS[office.effort]]);
    row.append(
      el('h3', '', `${AGENT_NAMES[office.agent]} · ${model}`),
      el('div', 'folder', office.name),
      facts(rows),
      el('h4', '', 'Now'),
      current(act),
    );
    const past = history(office);
    if (past.length) row.append(el('h4', '', 'Before that'), ...past);
    list.append(row);
  }
  return list;
}

export function renderPanel(panel: HTMLElement, o: House, wall: WallMs): void {
  const parts: HTMLElement[] = [el('h2', '', o.name), el('div', 'folder', o.cwd)];
  const tools: Fact = ['Tools used', String(o.tools)];
  if (o.partners.length) {
    parts.push(facts([tools]));
  } else {
    parts.push(
      facts([
        ['Agent', AGENT_NAMES[o.agent]],
        ['Model', parseModel(o.model).label || 'unknown'],
        ['Effort', o.effort ? EFFORT_WORDS[o.effort] : 'not set'],
        ...runtimeFacts(o, wall),
        tools,
      ]),
      section('Now', current(visualAct(o, wall))),
    );
  }
  if (o.todos.length) {
    const done = o.todos.filter((t) => t.status === 'completed').length;
    const list = el('ul', 'todos');
    list.append(...o.todos.map((t) => el('li', t.status, `${TODO_MARK[t.status]} ${t.text}`)));
    parts.push(section(`Todos ${done} of ${o.todos.length}`, list));
  }

  if (o.partners.length) {
    parts.push(sessionList(o, wall));
  } else {
    const past = history(o);
    if (past.length) parts.push(section('Before that', ...past));
  }

  if (o.helpers.length) {
    const rows = o.helpers.map((h) => {
      const row = doing(describe(h.activity), h.activity.detail);
      row.prepend(el('b', '', `${h.type || 'helper'} `));
      return row;
    });
    parts.push(section('Little helpers', ...rows));
  }

  panel.replaceChildren(...parts);
}
