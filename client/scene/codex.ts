import type { SpriteShape, Tier } from './claude.ts';

const visor = '#234460';
const scarf = '#89eeef';

export const codexTier: Tier = { lvl: 2, size: 1, col: '#579bce', aura: 0 };

export const codexShape: SpriteShape = {
  body: [
    [4, -0.5, 10, 2.45],
    [3, 1.95, 12, 2.05],
  ],
  legs: [
    [4.4, 3],
    [10.6, 3],
  ],
  eyes: [
    [5.5, 0.45],
    [11.5, 0.45],
  ],
  trim: [
    [[4.9, 0.25, 8.2, 1.4], visor],
    [[3, 2.15, 12, 0.4], scarf],
    [[11, 2.55, 1.3, 0.85], scarf],
  ],
  back: [
    { across: [3, 15], height: [0, 11], depth: [-5, 5] },
    { across: [4, 14], height: [11, 23], depth: [-4, 4] },
    { across: [3, 15], height: [8, 10], depth: [-5.2, 5], color: scarf },
    { across: [11, 12.3], height: [4, 8], depth: [-5.2, -4.5], color: scarf },
  ],
  top: 28,
};
