import { el } from './panel.ts';
import type { Quality } from './quality.ts';

export type { Quality } from './quality.ts';

// Stores each setting in localStorage as `agentovo.<id>`.
export type Choice<T extends string> = {
  id: string;
  label: string;
  choices: readonly (readonly [T, string])[];
  value: T;
  set(value: T): void;
  onChange(fn: () => void): void;
};

type Options<T extends string> = readonly [readonly [T, string], ...(readonly [T, string])[]];

function choice<T extends string>(id: string, label: string, choices: Options<T>, fallback = choices[0][0]): Choice<T> {
  const stored = localStorage.getItem(`agentovo.${id}`);
  const listeners: (() => void)[] = [];
  const c: Choice<T> = {
    id,
    label,
    choices,
    value: choices.find(([v]) => v === stored)?.[0] ?? fallback,
    set(value) {
      if (c.value === value) return;
      c.value = value;
      localStorage.setItem(`agentovo.${id}`, value);
      for (const fn of listeners) fn();
    },
    onChange(fn) {
      listeners.push(fn);
    },
  };
  return c;
}

export const idleHouses = choice('idle', 'Resting houses', [
  ['show', 'Show'],
  ['row', 'Small row'],
  ['hide', 'Hide'],
]);

export const grouping = choice('grouping', 'Houses', [
  ['session', 'One per session'],
  ['project', 'One per project'],
]);

export const sound = choice('sound', 'Sound', [
  ['off', 'Off'],
  ['on', 'On'],
]);

export const quality = choice<Quality>(
  'quality',
  'Quality',
  [
    ['low', 'Low'],
    ['medium', 'Medium'],
    ['high', 'High'],
  ],
  'high',
);

const SETTINGS: readonly { setting: Choice<string>; inline: boolean }[] = [
  { setting: grouping, inline: false },
  { setting: idleHouses, inline: false },
  { setting: quality, inline: false },
  { setting: sound, inline: true },
];

export type Settings = { toggle(open?: boolean): void; readonly open: boolean };

// The gear button in the top-left corner and its settings panel.
export function createSettings(): Settings {
  const gear = document.getElementById('gear');
  const panel = document.getElementById('settings');
  if (!gear || !panel) throw new Error('#gear or #settings missing in index.html');

  const toggle = (open = panel.hidden) => {
    const focusGear = open || panel.contains(document.activeElement);
    panel.hidden = !open;
    gear.setAttribute('aria-expanded', String(open));
    if (focusGear) gear.focus();
  };
  gear.addEventListener('click', () => toggle());
  addEventListener('pointerdown', (e) => {
    if (!panel.hidden && e.target instanceof Node && !panel.contains(e.target) && !gear.contains(e.target))
      toggle(false);
  });

  const head = el('div', 'settings-head');
  const title = el('h2', '', 'Settings');
  title.id = 'settings-title';
  const shortcut = el('kbd', 'shortcut', ',');
  shortcut.title = 'Press , to toggle settings';
  head.append(title, shortcut);

  const body = el('div', 'settings-body');
  const rows = SETTINGS.map(({ setting: c, inline }) => {
    const labelId = `setting-${c.id}`;
    const group = el('div', inline ? 'choice inline' : 'choice');
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-labelledby', labelId);

    const heading = el('span', 'choice-label', c.label);
    heading.id = labelId;

    const options = el('div', 'choice-options');
    for (const [value, label] of c.choices) {
      const input = el('input', '');
      input.type = 'radio';
      input.name = c.id;
      input.value = value;
      input.checked = c.value === value;
      input.addEventListener('change', () => c.set(value));
      const option = el('label', '');
      option.append(input, el('span', 'choice-tile', label));
      options.append(option);
    }

    group.append(heading, options);
    return group;
  });

  body.append(...rows);
  panel.replaceChildren(head, body);

  return {
    toggle,
    get open() {
      return !panel.hidden;
    },
  };
}
