import type { Office } from '../shared/village.ts';
import { readStorage, writeStorage } from './storage.ts';

const KEY = 'agentovo.dismissed';

export function loadDismissed(): Set<string> {
  try {
    const keys: unknown = JSON.parse(readStorage(KEY) ?? '[]');
    return new Set(Array.isArray(keys) ? keys.filter((key): key is string => typeof key === 'string') : []);
  } catch {
    return new Set();
  }
}

export function saveDismissed(keys: Set<string>): void {
  writeStorage(KEY, JSON.stringify([...keys]));
}

export function restoreActive(keys: Set<string>, offices: Office[]): void {
  if (keys.size === 0) return;
  const count = keys.size;
  for (const office of offices) {
    if (
      !office.leaving &&
      (office.activity.kind !== 'idle' || office.helpers.some((helper) => helper.activity.kind !== 'idle'))
    )
      keys.delete(office.key);
  }
  if (keys.size !== count) saveDismissed(keys);
}
