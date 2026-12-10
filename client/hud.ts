import type { Office } from '../shared/village.ts';
import type { House } from './houses.ts';
import { el, renderPanel } from './panel.ts';
import type { Act } from './rooms.ts';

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
export type Focus = { office: House; act: Act };

export type Connection = 'connecting' | 'open' | 'closed';

export type Hud = {
  place(list: Placement[], room: { top: number; bottom: number }): void;
  update(offices: Office[], focus: Focus | null, wall: number): void;
  setConnection(c: Connection): void;
};

export function createHud(onDemo: () => void): Hud {
  const tags = new Map<string, Tag>();
  const layer = byId('tags');
  const waiting = byId('waiting');
  const empty = byId('empty');
  const conn = byId('conn');
  const panel = byId('panel');

  byId('demo').addEventListener('click', onDemo);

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
  };
}
