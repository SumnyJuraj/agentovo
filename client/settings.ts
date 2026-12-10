import { el } from './panel.ts';

// One setting: a few choices, kept in localStorage as `agentovo.<id>`; the first choice is the default.
export type Choice<T extends string> = {
  id: string;
  label: string;
  choices: readonly (readonly [T, string])[];
  value: T;
  set(value: T): void;
  onChange(fn: () => void): void;
};

type Options<T extends string> = readonly [readonly [T, string], ...(readonly [T, string])[]];

function choice<T extends string>(id: string, label: string, choices: Options<T>): Choice<T> {
  const stored = localStorage.getItem(`agentovo.${id}`);
  const listeners: (() => void)[] = [];
  const c: Choice<T> = {
    id,
    label,
    choices,
    value: choices.find(([v]) => v === stored)?.[0] ?? choices[0][0],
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

export const lightMode = choice('lightMode', 'Light mode', [
  ['off', 'Off'],
  ['on', 'On'],
]);

const SETTINGS: Choice<string>[] = [grouping, idleHouses, sound, lightMode];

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
  ['Fable, Mythos', 'largest, floats, glowing eyes, a halo, sparks'],
  ['Order', 'drag an island to another place; the order stays after a reload'],
];

// The gear shows when the pointer comes this close to its corner, in CSS pixels.
const NEAR_PX = 160;

export type Settings = { toggle(open?: boolean): void; readonly open: boolean };

// The gear in the top left corner and its panel: a list of settings, then the legend.
export function createSettings(): Settings {
  const gear = document.getElementById('gear');
  const panel = document.getElementById('settings');
  if (!gear || !panel) throw new Error('#gear or #settings missing in index.html');

  const toggle = (open = panel.hidden) => {
    panel.hidden = !open;
    gear.setAttribute('aria-expanded', String(open));
  };
  gear.addEventListener('click', () => toggle());
  addEventListener('pointerdown', (e) => {
    if (!panel.hidden && e.target instanceof Node && !panel.contains(e.target) && !gear.contains(e.target))
      toggle(false);
  });
  addEventListener('pointermove', (e) => {
    gear.classList.toggle('near', Math.hypot(e.clientX, e.clientY) < NEAR_PX);
  });

  const rows = SETTINGS.map((c) => {
    const set = el('fieldset', 'choice');
    set.append(el('legend', '', c.label));
    for (const [value, label] of c.choices) {
      const input = el('input', '');
      input.type = 'radio';
      input.name = c.id;
      input.checked = c.value === value;
      input.addEventListener('change', () => c.set(value));
      const option = el('label', '');
      option.append(input, el('span', 'pill', label));
      set.append(option);
    }
    return set;
  });

  const legend = el('ul', 'legend');
  legend.append(
    ...LEGEND.map(([name, text]) => {
      const row = el('li', '');
      row.append(el('b', '', name), el('span', '', text));
      return row;
    }),
  );
  const more = el('details', '');
  more.append(el('summary', '', 'What the pictures mean'), legend);
  panel.append(...rows, more);

  return {
    toggle,
    get open() {
      return !panel.hidden;
    },
  };
}
