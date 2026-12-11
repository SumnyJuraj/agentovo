export type Quality = 'low' | 'medium' | 'high';

export const QUALITY = {
  low: { maxDpr: 1, frameInterval: 1000 / 30, particleRate: 1, sparkRate: 0 },
  medium: { maxDpr: 1.5, frameInterval: 1000 / 45, particleRate: 0.5, sparkRate: 0.5 },
  high: { maxDpr: 2, frameInterval: 0, particleRate: 1, sparkRate: 1 },
} satisfies Record<Quality, { maxDpr: number; frameInterval: number; particleRate: number; sparkRate: number }>;
