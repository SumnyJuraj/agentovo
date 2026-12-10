import type { Activity } from '../shared/village.ts';

export function toolActivity(_name: string, _input: Record<string, unknown>, _now: number): Activity {
  throw new Error('not implemented');
}
