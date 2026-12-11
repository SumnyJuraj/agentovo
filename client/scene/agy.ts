import type { SpriteShape, Tier } from './claude.ts';

const lilac = '#ebc8ff';
const plum = '#593d79';

export const agyTier: Tier = { lvl: 2, size: 0.94, col: '#b479d2', aura: 0 };

export const agyShape: SpriteShape = {
  body: [
    [3, -1.4, 2, 2.5],
    [13, -1.4, 2, 2.5],
    [3, 0.55, 12, 1.6],
    [4, 2.15, 10, 1.1],
    [5.5, 3.25, 7, 0.75],
  ],
  legs: [
    [6, 2],
    [10, 2],
  ],
  eyes: [
    [5.4, 1],
    [11.6, 1],
  ],
  trim: [
    [[3.5, -1.1, 0.9, 1.55], lilac],
    [[13.6, -1.1, 0.9, 1.55], lilac],
    [[6, 2.2, 6, 1.1], lilac],
    [[8, 1.78, 2, 0.24], plum],
  ],
  back: [
    { across: [5, 13], height: [0, 6], depth: [-4, 4] },
    { across: [4, 14], height: [6, 12], depth: [-5, 5] },
    { across: [3, 15], height: [12, 19], depth: [-5, 4] },
    { across: [3, 5], height: [19, 28], depth: [-4, 2] },
    { across: [13, 15], height: [19, 28], depth: [-4, 2] },
    { across: [7, 11], height: [8, 11], depth: [-5.2, -4], color: plum },
  ],
  top: 32,
};
