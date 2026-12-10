import type { Office } from '../shared/village.ts';
import { el, renderPanel } from './panel.ts';
import type { Act } from './rooms.ts';

const LEGEND: [string, string][] = [
  ['Arrive', 'floats in and waves, then reads in the armchair until the first task'],
  ['Thinking', 'hand on chin, thought bubble; a dove brings your prompt'],
  ['Coding', 'types at the computer, back to you; paragraphs on the screen when it writes docs'],
  ['Reading', 'open book at the bookshelf; magnifier at the easel for an image or PDF'],
  ['Searching', 'magnifier at the bookshelf, also for ls, cat and grep'],
  ['Web', 'telescope for a search, globe for a page'],
  ['Terminal', 'types at the same computer; the screen shows the command and its output'],
  ['Push, deploy', 'a paper plane or a rocket flies out of the window'],
  ['Installs', 'crates pile up on the floor'],
  ['Planning', 'writes the todo list on the chalkboard, or reads it'],
  ['Magic', 'wand at the portal: skills and MCP tools'],
  ['Mail', 'a dove carries a message out'],
  ['Summon', 'wand at the rune circle; it glows while helpers work'],
  ['Little Claudes', 'every subagent is a little Claude that runs off to do its own job; its color shows its type'],
  ['Asking', '"?" or "!" above the head, the cat wakes up: it needs you; points at the chalkboard for a plan'],
  ['Done', 'cheers, then sleeps in bed with the lights out until the next task'],
  ['Compact', 'sweeps with a broom'],
  ['Leave', 'waves and fades out'],
  ['Error', 'a red cross above the head and a bug at the feet for a moment'],
  ['Haiku', 'small, a sprout, pink cheeks, petals'],
  ['Sonnet', 'the classic terminal Claude'],
  ['Opus', 'larger, sunglasses, dark cape, warm aura'],
  ['Fable, Mythos', 'largest, floats, glowing eyes, fire crown, sparks'],
  ['Idle row', 'the button at the top right tucks resting islands into a row at the bottom'],
  ['Order', 'drag an island to another place; the order stays after a reload'],
];

// The sign of a small island in the idle row stays big enough to read.
const SMALL_SIGN = 0.5;

const DESKTOP_MARK =
  '<svg viewBox="0 0 12 10" width="12" height="10" aria-label="desktop app"><rect x="0.5" y="0.5" width="11" height="7" rx="1" fill="none" stroke="currentColor"/><rect x="4" y="8.5" width="4" height="1" fill="currentColor"/></svg>';

function byId(id: string): HTMLElement {
  const e = document.getElementById(id);
  if (!e) throw new Error(`#${id} missing in index.html`);
  return e;
}

// Where one office's sign and info line go this frame. A small island has no info line.
export type Placement = {
  office: Office;
  x: number;
  y: number;
  s: number;
  alpha: number;
  line: { words: string; detail: string } | null;
};

type Tag = { sign: HTMLElement; name: HTMLElement; line: HTMLElement; words: HTMLElement; detail: HTMLElement };

// The office in the zoomed room and what its character acts out.
export type Focus = { office: Office; act: Act };

export type Connection = 'connecting' | 'open' | 'closed';

export type Hud = {
  place(list: Placement[], room: { top: number; bottom: number }): void;
  update(offices: Office[], focus: Focus | null, wall: number): void;
  setConnection(c: Connection): void;
  toggleLegend(open?: boolean): void;
};

export function createHud(onDemo: () => void, idleRow: { on: boolean; set(on: boolean): void }): Hud {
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
  const rowToggle = byId('idle-row');
  rowToggle.setAttribute('aria-pressed', String(idleRow.on));
  rowToggle.addEventListener('click', () => {
    const on = rowToggle.getAttribute('aria-pressed') !== 'true';
    rowToggle.setAttribute('aria-pressed', String(on));
    idleRow.set(on);
  });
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
    const line = el('div', 'line');
    const words = el('span', 'words');
    const detail = el('span', 'where');
    line.append(words, detail);
    layer.append(sign, line);
    const tag = { sign, name, line, words, detail };
    tags.set(o.key, tag);
    return tag;
  }

  return {
    place(list, room) {
      const keep = new Set<string>();
      for (const { office: o, x, y, s, alpha, line } of list) {
        keep.add(o.key);
        const tag = tagFor(o);
        if (tag.name.textContent !== o.name) tag.name.textContent = o.name;
        const mark = tag.sign.querySelector('svg');
        if (o.desktop && !mark) tag.name.insertAdjacentHTML('afterend', DESKTOP_MARK);
        if (!o.desktop && mark) mark.remove();
        tag.sign.title = o.cwd;
        const signScale = line ? s : Math.max(s, SMALL_SIGN);
        tag.sign.style.transform = `translate(${x - 150}px, ${y + room.top * s}px) scale(${signScale})`;
        tag.sign.style.opacity = String(alpha);
        tag.sign.classList.toggle('small', !line);
        tag.line.hidden = !line;
        if (!line) continue;
        if (tag.words.textContent !== line.words) tag.words.textContent = line.words;
        if (tag.detail.textContent !== line.detail) tag.detail.textContent = line.detail;
        tag.line.style.transform = `translate(${x - 150}px, ${y + room.bottom * s}px) scale(${s})`;
        tag.line.style.opacity = String(alpha);
      }
      for (const [key, tag] of tags) {
        if (keep.has(key)) continue;
        tag.sign.remove();
        tag.line.remove();
        tags.delete(key);
      }
    },

    update(offices, focus, wall) {
      const n = offices.filter((o) => o.activity.kind === 'asking' && !o.leaving).length;
      waiting.hidden = n === 0;
      waiting.textContent = `${n} waiting`;
      document.title = n ? `(${n}) Agentovo` : 'Agentovo';
      empty.hidden = offices.length > 0;
      panel.classList.toggle('open', focus !== null);
      if (focus) renderPanel(panel, focus.office, focus.act, wall);
    },

    setConnection(c) {
      conn.textContent =
        c === 'open' ? 'Connected to the server.' : c === 'closed' ? 'The server does not answer.' : 'Connecting…';
    },

    toggleLegend,
  };
}
