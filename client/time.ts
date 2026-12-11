export type PerfMs = number & { readonly clock: 'performance' };
export type WallMs = number & { readonly clock: 'wall' };

export const perfTime = (ms: number): PerfMs => ms as PerfMs;
export const wallTime = (): WallMs => Date.now() as WallMs;
