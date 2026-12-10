import type { Activity, Office } from '../shared/village.ts';
import { parseModel } from './model.ts';

// Short words for an activity, for the zoom panel.
const LABELS: Record<string, string> = {
  arrive: 'arrived',
  idle: 'resting',
  thinking: 'thinking',
  'thinking/prompt': 'got a prompt',
  coding: 'coding',
  reading: 'reading',
  searching: 'searching',
  'web/search': 'web search',
  'web/fetch': 'reading a page',
  terminal: 'terminal',
  'terminal/test': 'tests',
  'terminal/git': 'git',
  'terminal/install': 'installing',
  'terminal/build': 'building',
  planning: 'planning',
  magic: 'magic',
  mail: 'message',
  summon: 'helper',
  asking: 'asking',
  'asking/permission': 'permission',
  compact: 'compacting',
  leave: 'leaving',
};

const label = (a: Activity): string => LABELS[`${a.kind}/${a.variant}`] ?? LABELS[a.kind] ?? a.kind;

const LEGEND: [string, string][] = [
  ['Arrive', 'floats in and waves'],
  ['Thinking', 'hand on chin, thought bubble; a dove brings your prompt'],
  ['Coding', 'types at the desk'],
  ['Reading', 'open book at the bookshelf'],
  ['Searching', 'magnifier at the bookshelf'],
  ['Web', 'telescope for a search, globe for a page'],
  ['Terminal', 'at the workbench; flasks for tests, a sprig for git, crates for installs'],
  ['Planning', 'writes the todo list on the chalkboard'],
  ['Magic', 'wand at the portal: skills and MCP tools'],
  ['Mail', 'a dove carries a message out'],
  ['Summon', 'wand at the rune circle; it glows while helpers work'],
  ['Little Claudes', 'every subagent is a little Claude that runs off to do its own job; its color shows its type'],
  ['Asking', '"?" or "!" above the head, the cat wakes up: it needs you'],
  ['Idle', 'tea in the armchair; falls asleep after a while'],
  ['Compact', 'sweeps with a broom'],
  ['Leave', 'waves and fades out'],
  ['Error', 'a red cross above the head for a moment'],
  ['Haiku', 'small, a sprout, pink cheeks, petals'],
  ['Sonnet', 'the classic terminal Claude'],
  ['Opus', 'larger, sunglasses, dark cape, warm aura'],
  ['Fable, Mythos', 'largest, floats, glowing eyes, fire crown, sparks'],
  ['Effort', 'bars next to the head, 1 (low) to 5 (max); they pulse while it thinks'],
];

const DESKTOP_MARK =
  '<svg viewBox="0 0 12 10" width="12" height="10" aria-label="desktop app"><rect x="0.5" y="0.5" width="11" height="7" rx="1" fill="none" stroke="currentColor"/><rect x="4" y="8.5" width="4" height="1" fill="currentColor"/></svg>';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = className;
  e.textContent = text;
  return e;
}

function byId(id: string): HTMLElement {
  const e = document.getElementById(id);
  if (!e) throw new Error(`#${id} missing in index.html`);
  return e;
}

function duration(ms: number): string {
  const m = Math.floor(ms / 60000);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

// Where one office's sign and detail line go this frame.
export type Placement = { office: Office; x: number; y: number; s: number; alpha: number; detail: string };

type Tag = { sign: HTMLElement; name: HTMLElement; detail: HTMLElement };

export type Connection = 'connecting' | 'open' | 'closed';

export type Hud = {
  place(list: Placement[], room: { top: number; bottom: number }): void;
  update(offices: Office[], focus: Office | null, wall: number): void;
  setConnection(c: Connection): void;
  toggleLegend(open?: boolean): void;
};

export function createHud(onDemo: () => void): Hud {
  const tags = new Map<string, Tag>();
  const layer = byId('tags');
  const waiting = byId('waiting');
  const legend = byId('legend');
  const empty = byId('empty');
  const conn = byId('conn');
  const panel = byId('panel');

  const toggleLegend = (open = legend.hidden) => {
    legend.hidden = !open;
  };
  byId('help').addEventListener('click', () => toggleLegend());
  legend.addEventListener('click', (e) => {
    if (e.target === legend) toggleLegend(false);
  });
  byId('demo').addEventListener('click', onDemo);
  byId('legend-list').append(
    ...LEGEND.map(([name, text]) => {
      const row = el('li', '');
      row.append(el('b', '', name), el('span', '', text));
      return row;
    }),
  );

  function tagFor(o: Office): Tag {
    const hit = tags.get(o.key);
    if (hit) return hit;
    const sign = el('div', 'sign');
    const name = el('span', 'name');
    const plank = el('span', 'plank');
    plank.append(name);
    sign.append(plank);
    const detail = el('div', 'detail');
    layer.append(sign, detail);
    const tag = { sign, name, detail };
    tags.set(o.key, tag);
    return tag;
  }

  return {
    place(list, room) {
      const keep = new Set<string>();
      for (const { office: o, x, y, s, alpha, detail } of list) {
        keep.add(o.key);
        const tag = tagFor(o);
        if (tag.name.textContent !== o.name) tag.name.textContent = o.name;
        const mark = tag.sign.querySelector('svg');
        if (o.desktop && !mark) tag.name.insertAdjacentHTML('afterend', DESKTOP_MARK);
        if (!o.desktop && mark) mark.remove();
        tag.sign.title = o.cwd;
        if (tag.detail.textContent !== detail) tag.detail.textContent = detail;
        tag.sign.style.transform = `translate(${x - 150}px, ${y + room.top * s}px) scale(${s})`;
        tag.detail.style.transform = `translate(${x - 150}px, ${y + room.bottom * s}px) scale(${s})`;
        tag.sign.style.opacity = tag.detail.style.opacity = String(alpha);
      }
      for (const [key, tag] of tags) {
        if (keep.has(key)) continue;
        tag.sign.remove();
        tag.detail.remove();
        tags.delete(key);
      }
    },

    update(offices, focus, wall) {
      const n = offices.filter((o) => o.activity.kind === 'asking' && !o.leaving).length;
      waiting.hidden = n === 0;
      waiting.textContent = `${n} waiting`;
      document.title = n ? `(${n}) Agentovo` : 'Agentovo';
      empty.hidden = offices.length > 0;
      panel.hidden = !focus;
      if (!focus) return;
      const done = focus.todos.filter((t) => t.status === 'completed').length;
      const facts = [
        focus.model ? parseModel(focus.model).label : '',
        focus.effort ? `effort ${focus.effort}` : '',
        duration(wall - focus.startedAt),
        focus.todos.length ? `todos ${done}/${focus.todos.length}` : '',
      ].filter(Boolean);
      const past = focus.history.filter((a) => a.since !== focus.activity.since).slice(0, 3);
      const rows = past.map((a) => {
        const li = el('li', '', label(a));
        if (a.detail) li.append(el('span', 'muted', ` ${a.detail}`));
        return li;
      });
      const list = el('ul', '');
      list.append(...rows);
      const helpers = focus.helpers.map((h) => h.type || 'helper');
      const team = helpers.length ? [el('div', 'facts', `little Claudes: ${helpers.join(', ')}`)] : [];
      panel.replaceChildren(el('div', 'facts', facts.join(' · ')), ...team, list);
    },

    setConnection(c) {
      conn.textContent =
        c === 'open' ? 'Connected to the server.' : c === 'closed' ? 'The server does not answer.' : 'Connecting…';
    },

    toggleLegend,
  };
}
