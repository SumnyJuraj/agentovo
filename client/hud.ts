import type { Office } from '../shared/village.ts';
import { byId, el } from './dom.ts';
import { type House, waitingResidents } from './houses.ts';
import { renderPanel } from './panel.ts';
import type { WallMs } from './time.ts';

// The sign of a small island in the idle row stays big enough to read.
const SMALL_SIGN = 0.5;

const DESKTOP_MARK =
  '<svg viewBox="0 0 12 10" width="12" height="10" aria-label="desktop app"><rect x="0.5" y="0.5" width="11" height="7" rx="1" fill="none" stroke="currentColor"/><rect x="4" y="8.5" width="4" height="1" fill="currentColor"/></svg>';

// Where one office's sign and info line go this frame. A small island has no info line.
export type Placement = {
  office: House;
  x: number;
  y: number;
  s: number;
  alpha: number;
  hover: number;
  hovered: boolean;
  interactive: boolean;
  resting: boolean;
  line: { words: string; detail: string } | null;
};

type Tag = {
  sign: HTMLElement;
  plank: HTMLElement;
  dismiss: HTMLButtonElement;
  name: HTMLElement;
  line: HTMLElement;
  words: HTMLElement;
  detail: HTMLElement;
  mark: SVGElement | null;
  transform: string;
  lineTransform: string;
  opacity: string;
  lineOpacity: string;
  title: string;
  small: boolean;
  interactive: boolean;
  hover: string;
  hovered: boolean;
  lineHidden: boolean;
};

type Connection = 'connecting' | 'open' | 'closed';

type Hud = {
  place(list: Placement[], room: { top: number; bottom: number }): void;
  update(offices: Office[], focus: House | null, wall: WallMs): void;
  showNavigation(visible: boolean): void;
  showActivity(hint: { text: string; x: number; y: number } | null): void;
  setConnection(c: Connection): void;
};

export function createHud(
  onDemo: () => void,
  onNavigate: (step: -1 | 1) => void,
  onFocus: (key: string) => void,
  onDismiss: (key: string) => void,
): Hud {
  const tags = new Map<string, Tag>();
  const layer = byId('tags', HTMLElement);
  const waiting = byId('waiting', HTMLElement);
  const empty = byId('empty', HTMLElement);
  const conn = byId('conn', HTMLElement);
  const panel = byId('panel', HTMLElement);
  const previous = byId('previous-room', HTMLButtonElement);
  const next = byId('next-room', HTMLButtonElement);
  const activity = el('div', 'activity-hint');
  activity.hidden = true;
  layer.append(activity);

  byId('demo', HTMLElement).addEventListener('click', onDemo);
  previous.addEventListener('click', () => onNavigate(-1));
  next.addEventListener('click', () => onNavigate(1));

  function tagFor(o: Office): Tag {
    const hit = tags.get(o.key);
    if (hit) return hit;
    const sign = el('div', 'sign');
    sign.dataset.house = o.key;
    const name = el('span', 'name');
    const plank = el('span', 'plank');
    plank.addEventListener('click', () => onFocus(o.key));
    const dismiss = el('button', 'dismiss-house', '×');
    dismiss.type = 'button';
    dismiss.hidden = true;
    dismiss.setAttribute('aria-label', 'Dismiss idle house');
    dismiss.addEventListener('click', (e) => {
      e.stopPropagation();
      onDismiss(o.key);
    });
    plank.append(name, dismiss);
    sign.append(plank);
    const line = el('div', 'line');
    const words = el('span', 'words');
    const detail = el('span', 'where');
    line.append(words, detail);
    layer.append(sign, line);
    const tag: Tag = {
      sign,
      plank,
      dismiss,
      name,
      line,
      words,
      detail,
      mark: null,
      transform: '',
      lineTransform: '',
      opacity: '',
      lineOpacity: '',
      title: '',
      small: false,
      interactive: false,
      hover: '',
      hovered: false,
      lineHidden: true,
    };
    tags.set(o.key, tag);
    return tag;
  }

  return {
    place(list, room) {
      const keep = new Set<string>();
      for (const { office: o, x, y, s, alpha, hover, hovered, interactive, resting, line } of list) {
        keep.add(o.key);
        const tag = tagFor(o);
        if (tag.name.textContent !== o.name) tag.name.textContent = o.name;
        const desktop = o.desktop || o.partners.some((p) => p.desktop);
        if (desktop && !tag.mark) {
          tag.name.insertAdjacentHTML('afterend', DESKTOP_MARK);
          tag.mark = tag.sign.querySelector('svg');
        }
        if (!desktop && tag.mark) {
          tag.mark.remove();
          tag.mark = null;
        }
        if (tag.title !== o.cwd) {
          tag.title = o.cwd;
          tag.sign.title = o.cwd;
        }
        const signScale = line ? s : Math.max(s, SMALL_SIGN);
        const transform = `translate(${x - 150}px, ${y + room.top * s}px) scale(${signScale})`;
        if (tag.transform !== transform) {
          tag.transform = transform;
          tag.sign.style.transform = transform;
        }
        const opacity = String(alpha);
        if (tag.opacity !== opacity) {
          tag.opacity = opacity;
          tag.sign.style.opacity = opacity;
        }
        if (tag.small !== !line) {
          tag.small = !line;
          tag.sign.classList.toggle('small', !line);
        }
        if (tag.interactive !== interactive) {
          tag.interactive = interactive;
          tag.sign.classList.toggle('interactive', interactive);
        }
        const dismissHidden = !interactive || !resting;
        if (tag.dismiss.hidden !== dismissHidden) tag.dismiss.hidden = dismissHidden;
        if (tag.hovered !== hovered) {
          tag.hovered = hovered;
          tag.sign.classList.toggle('hovered', hovered);
        }
        const brightness = (1 + 0.18 * hover).toFixed(3);
        if (tag.hover !== brightness) {
          tag.hover = brightness;
          if (hover > 0) tag.plank.style.setProperty('--sign-filter', `brightness(${brightness})`);
          else tag.plank.style.removeProperty('--sign-filter');
        }
        if (tag.lineHidden !== !line) {
          tag.lineHidden = !line;
          tag.line.hidden = !line;
        }
        if (!line) continue;
        if (tag.words.textContent !== line.words) tag.words.textContent = line.words;
        if (tag.detail.textContent !== line.detail) tag.detail.textContent = line.detail;
        const lineTransform = `translate(${x - 150}px, ${y + room.bottom * s}px) scale(${s})`;
        if (tag.lineTransform !== lineTransform) {
          tag.lineTransform = lineTransform;
          tag.line.style.transform = lineTransform;
        }
        if (tag.lineOpacity !== opacity) {
          tag.lineOpacity = opacity;
          tag.line.style.opacity = opacity;
        }
      }
      for (const [key, tag] of tags) {
        if (keep.has(key)) continue;
        tag.sign.remove();
        tag.line.remove();
        tags.delete(key);
      }
    },

    update(offices, focus, wall) {
      const n = waitingResidents(offices).length;
      waiting.hidden = n === 0;
      waiting.textContent = `${n} waiting`;
      document.title = n ? `(${n}) Agentovo` : 'Agentovo';
      empty.hidden = offices.length > 0;
      panel.classList.toggle('open', focus !== null);
      if (focus) renderPanel(panel, focus, wall);
    },

    showNavigation(visible) {
      previous.hidden = !visible;
      next.hidden = !visible;
    },

    showActivity(hint) {
      if (activity.hidden !== (hint === null)) activity.hidden = hint === null;
      if (!hint) return;
      const { text, x, y } = hint;
      if (activity.textContent !== text) activity.textContent = text;
      activity.style.left = `${x}px`;
      activity.style.top = `${y}px`;
    },

    setConnection(c) {
      conn.textContent =
        c === 'open' ? 'Connected to the server.' : c === 'closed' ? 'The server does not answer.' : 'Connecting…';
    },
  };
}
