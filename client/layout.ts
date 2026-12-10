// The box one island needs in room pixels, from the sign above to the detail line below, around the room origin.
export const ISLAND = { w: 410, top: -190, h: 640 };

// The room itself (walls and floor) in room pixels; the camera fits it into the view when zoomed.
export const ROOM = { w: 390, h: 315, cy: 22 };

export const HEADER = 48;
const MARGIN = 10;
const MAX_SCALE = 1.75;
const ROW_SCALE = 0.24;

// Where one island goes: origin (x, y) and scale s.
export type Spot = { x: number; y: number; s: number };

export type Box = { x: number; y: number; w: number; h: number };

// The area under the header that islands may fill.
export function villageBox(width: number, height: number): Box {
  return { x: MARGIN, y: HEADER, w: width - 2 * MARGIN, h: height - HEADER - MARGIN };
}

// Lays out n islands in the grid that gives them the largest size inside the box.
export function grid(n: number, box: Box): Spot[] {
  let best = { s: 0, cols: 1, rows: 1 };
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const s = Math.min(box.w / cols / ISLAND.w, box.h / rows / ISLAND.h);
    if (s > best.s) best = { s, cols, rows };
  }
  const s = Math.min(best.s, MAX_SCALE);
  const cellW = box.w / best.cols;
  const cellH = box.h / best.rows;
  return Array.from({ length: n }, (_, i) => {
    const col = i % best.cols;
    const row = Math.floor(i / best.cols);
    const inRow = Math.min(best.cols, n - row * best.cols);
    const x = box.x + (box.w - inRow * cellW) / 2 + cellW * (col + 0.5);
    const top = box.y + cellH * row + (cellH - ISLAND.h * s) / 2;
    return { x, y: top - ISLAND.top * s, s };
  });
}

// Lays out n small islands in one row along the bottom of the box; `top` is where the row starts.
export function row(n: number, box: Box): { spots: Spot[]; top: number } {
  const s = Math.min(ROW_SCALE, box.w / n / ISLAND.w);
  const top = box.y + box.h - ISLAND.h * s;
  const x0 = box.x + (box.w - n * ISLAND.w * s) / 2;
  const spots = Array.from({ length: n }, (_, i) => ({ x: x0 + ISLAND.w * s * (i + 0.5), y: top - ISLAND.top * s, s }));
  return { spots, top };
}
