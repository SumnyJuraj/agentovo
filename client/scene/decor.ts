import { hsl } from './color.ts';
import { makeRock, type Rock } from './island.ts';
import { M, N } from './iso.ts';
import { hash, rng, TAU } from './math.ts';

export type Palette = {
  wallL: string;
  wallR: string;
  trim: string;
  rug: string;
  rug2: string;
  chair: string;
  arm: string;
};
export type Book = { shelf: number; u: number; w: number; h: number; c: string; lean: boolean };
export type Flower = { x: number; y: number; c: string; tuft: boolean };
// Width, indent and color of one line of code on the monitor.
export type CodeLine = [number, number, string];

// The look of one room. It comes from a hash of the office key, so an office keeps its room.
export type Decor = {
  pal: Palette;
  books: Book[];
  flowers: Flower[];
  codeLines: CodeLine[];
  rock: Rock;
  phase: number;
};

const FLOWER_COLORS = ['#ff9cc2', '#ffe17a', '#ffffff', '#c7a6ff', '#ff8f7a'];

export function makeDecor(key: string): Decor {
  const h = hash(key);
  const rand = rng(h);
  const hue = h % 360;
  const books: Book[] = [];
  for (let shelf = 0; shelf < 4; shelf++) {
    let u = 2;
    while (u < 35) {
      const w = 2.5 + rand() * 2.5;
      const bh = 13 + rand() * 7;
      const c = hsl(rand() * 360, 45 + rand() * 25, 55 + rand() * 15);
      books.push({ shelf, u, w, h: bh, c, lean: rand() < 0.1 });
      u += w + 0.4;
    }
  }
  const flowers = Array.from({ length: 26 }, () => {
    const front = rand() < 0.5;
    const x = front ? -M + rand() * (N + 2 * M) : N + 0.1 + rand() * (M - 0.2);
    const y = front ? N + 0.1 + rand() * (M - 0.2) : -M + rand() * (N + 2 * M);
    return { x, y, c: FLOWER_COLORS[Math.floor(rand() * 5)] ?? '#ffffff', tuft: rand() < 0.45 };
  });
  const rock = makeRock(rand);
  const codeLines = Array.from(
    { length: 16 },
    (): CodeLine => [4 + rand() * 14, rand() * 6, hsl(rand() * 360, 70, 72)],
  );
  return {
    pal: {
      wallL: hsl(hue, 52, 87),
      wallR: hsl(hue, 42, 80),
      trim: hsl(hue, 35, 62),
      rug: hsl(hue + 160, 50, 72),
      rug2: hsl(hue + 160, 45, 58),
      chair: hsl(hue + 200, 45, 62),
      arm: hsl(hue + 330, 55, 66),
    },
    books,
    flowers,
    codeLines,
    rock,
    phase: rand() * TAU,
  };
}
