import { readStorage, writeStorage } from './storage.ts';

// The order of the islands that the person sets by dragging, kept in the browser by office key.

const STORE = 'agentovo.order';

export function loadOrder(): string[] {
  try {
    const keys: unknown = JSON.parse(readStorage(STORE) ?? '[]');
    return Array.isArray(keys) ? keys.filter((k): k is string => typeof k === 'string') : [];
  } catch {
    return [];
  }
}

export function saveOrder(keys: string[]): void {
  writeStorage(STORE, JSON.stringify(keys));
}

// The keys of the present offices: known ones keep their order, unknown ones go at the end by start time.
export function arrange(order: string[], offices: { key: string; startedAt: number }[]): string[] {
  const present = new Set(offices.map((o) => o.key));
  const known = new Set(order);
  const fresh = offices
    .filter((o) => !known.has(o.key))
    .sort((a, b) => a.startedAt - b.startedAt || (a.key < b.key ? -1 : 1))
    .map((o) => o.key);
  return [...order.filter((k) => present.has(k)), ...fresh];
}

// Moves `key` to place `index` among `shown`, a subset of `order`; keys outside `shown` keep their places.
export function moveTo(order: string[], shown: string[], key: string, index: number): string[] {
  const moved = shown.filter((k) => k !== key);
  moved.splice(index, 0, key);
  const inShown = new Set(shown);
  let i = 0;
  return order.map((k) => (inShown.has(k) ? (moved[i++] ?? k) : k));
}
