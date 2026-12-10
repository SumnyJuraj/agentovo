// The box one island needs in room pixels, from the sign above to the detail line below, around the room origin.
export const ISLAND = { w: 410, top: -190, h: 640 };

const HEADER = 48;
const MARGIN = 10;
const MAX_SCALE = 1.75;

// One island's place: origin (x, y) and scale s; `cell` is its clickable area [x, y, w, h].
export type Cell = { x: number; y: number; s: number; cell: [number, number, number, number] };

// Lays out n islands in the grid that gives them the largest size in a window of width x height.
export function layout(n: number, width: number, height: number): Cell[] {
  const availW = width - 2 * MARGIN;
  const availH = height - HEADER - MARGIN;
  let best = { s: 0, cols: 1, rows: 1 };
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const s = Math.min(availW / cols / ISLAND.w, availH / rows / ISLAND.h);
    if (s > best.s) best = { s, cols, rows };
  }
  const s = Math.min(best.s, MAX_SCALE);
  const cellW = availW / best.cols;
  const cellH = availH / best.rows;
  return Array.from({ length: n }, (_, i) => {
    const col = i % best.cols;
    const row = Math.floor(i / best.cols);
    const inRow = Math.min(best.cols, n - row * best.cols);
    const x = MARGIN + (availW - inRow * cellW) / 2 + cellW * (col + 0.5);
    const top = HEADER + cellH * row + (cellH - ISLAND.h * s) / 2;
    return { x, y: top - ISLAND.top * s, s, cell: [x - cellW / 2, HEADER + cellH * row, cellW, cellH] };
  });
}
