import { dk, lt, mix, T } from './color.ts';
import { glow } from './glow.ts';
import { type Ctx, M, N, P, type Pt, poly } from './iso.ts';
import { lerp, TAU } from './math.ts';

// The lower edges of the grass slab: its left, front and right corners.
const SLAB_Z = -16;
const L = P(-M, N + M, SLAB_Z);
const B = P(N + M, N + M, SLAB_Z);
const R = P(N + M, -M, SLAB_Z);

// The y of the slab's lower front edge above x.
const edgeY = (x: number): number => B[1] - (Math.abs(x) / R[0]) * (B[1] - R[1]);

// Voxel columns hang from the slab in a GRID × GRID field; `depths` holds each column's length in voxels.
const GRID = 8;
const CELL = (N + 2 * M) / GRID;
const VOXEL = 10;

// Columns from back to front, so nearer columns cover the ones behind.
const ORDER = Array.from({ length: GRID * GRID }, (_, k): Pt => [Math.floor(k / GRID), k % GRID]).sort(
  (a, b) => a[0] + a[1] - b[0] - b[1],
);

// Soil, clay, stone and deep stone, down from the slab: the front-left and front-right face color of voxel row k.
function stratum(k: number): [string, string] {
  if (k < 2) return ['#9b6a46', '#7a5139'];
  if (k < 5) return ['#8f6d58', '#6f5245'];
  if (k < 10) return ['#837a91', '#625b72'];
  return ['#6a6482', '#4f4a64'];
}

type Strand = { at: Pt; len: number; phase: number };
type Crystal = { at: Pt; angle: number; len: number; w: number };
type Cluster = { crystals: Crystal[]; light: string; dark: string };
type Chunk = { at: Pt; size: number; phase: number; crystal: boolean };

// What hangs under an island. Each office gets one of three styles from its hash.
export type Rock =
  | { kind: 'voxel'; depths: number[] }
  | { kind: 'roots'; rim: Pt[]; roots: Strand[]; vines: Strand[]; lanterns: Strand[]; fall: Pt }
  | { kind: 'crystal'; rim: Pt[]; clusters: Cluster[]; chunks: Chunk[]; light: string; dark: string };

const GEMS: [[string, string], ...[string, string][]] = [
  ['#cdb8ff', '#8a6ee0'],
  ['#a8f5ef', '#3fb5b0'],
  ['#ffc4e2', '#d26fa6'],
];

const pick = <V>(rand: () => number, list: readonly [V, ...V[]]): V =>
  list[Math.floor(rand() * list.length)] ?? list[0];

// A point of the rim away from the corners.
const rimPoint = (rand: () => number, rim: Pt[]): Pt => rim[1 + Math.floor(rand() * (rim.length - 2))] ?? B;

// Points along the underside's outline between the left and right corners, `depth` below the front corner.
function makeRim(rand: () => number, depth: number, round: number, jitter: number, n: number): Pt[] {
  return Array.from({ length: n - 1 }, (_, k) => {
    const s = (k + 1) / n;
    const x = lerp(L[0], R[0], s) + (rand() - 0.5) * jitter;
    return [x, edgeY(x) + depth * Math.sin(Math.PI * s) ** round + (rand() - 0.5) * jitter];
  });
}

export function makeRock(rand: () => number): Rock {
  const kind = pick(rand, ['voxel', 'roots', 'crystal'] as const);
  if (kind === 'voxel') {
    const belly = 9 + rand() * 3;
    const depths = Array.from({ length: GRID * GRID }, (_, k) => {
      const half = (GRID - 1) / 2;
      const d = Math.hypot(Math.floor(k / GRID) - half, (k % GRID) - half) / (half + 0.5);
      return 1 + Math.floor(Math.max(0, belly * (1 - d * d)) + rand() * 1.8);
    });
    return { kind, depths };
  }
  if (kind === 'roots') {
    const rim = makeRim(rand, 78 + rand() * 18, 0.6, 10, 12);
    const strands = (count: number, len: number): Strand[] =>
      Array.from({ length: count }, () => {
        const [x, y] = rimPoint(rand, rim);
        return { at: [x + (rand() - 0.5) * 10, y - 6], len: len * (0.6 + rand() * 0.8), phase: rand() };
      });
    const fx = -40 - rand() * 80;
    return {
      kind,
      rim,
      roots: strands(6, 34),
      vines: strands(4, 46),
      lanterns: strands(2, 26),
      fall: [fx, edgeY(fx) + 22],
    };
  }
  const rim = makeRim(rand, 80 + rand() * 16, 0.75, 14, 9);
  const [light, dark] = pick(rand, GEMS);
  const clusters = Array.from({ length: 4 }, (_, c): Cluster => {
    const [x, y] = c < 3 ? rimPoint(rand, rim) : [(rand() - 0.5) * 140, edgeY(0) + 14 + rand() * 20];
    const out = c < 3 ? Math.PI / 2 + Math.atan2(-x, 220) : -Math.PI / 2 - 0.4 + rand() * 0.8;
    const [cl, cd] = rand() < 0.75 ? [light, dark] : pick(rand, GEMS);
    return {
      light: cl,
      dark: cd,
      crystals: Array.from({ length: 3 + Math.floor(rand() * 3) }, () => ({
        at: [x + (rand() - 0.5) * 12, y + (rand() - 0.5) * 6],
        angle: out + (rand() - 0.5) * 1.1,
        len: 16 + rand() * 16,
        w: 6 + rand() * 3,
      })),
    };
  });
  const chunks = Array.from(
    { length: 3 },
    (_, c): Chunk => ({
      at: [(c - 1) * 70 + (rand() - 0.5) * 30, 300 + rand() * 40],
      size: 7 + rand() * 7,
      phase: rand() * TAU,
      crystal: rand() < 0.5,
    }),
  );
  return { kind, rim, clusters, chunks, light, dark };
}

// The outline through the rim points: smooth for earth, straight for stone. The top runs along the slab.
function rimPath(g: Ctx, rim: Pt[], smooth: boolean): void {
  const pts = [L, ...rim, R];
  g.beginPath();
  g.moveTo(L[0], L[1]);
  for (const [k, [x, y]] of pts.entries()) {
    const next = pts[k + 1];
    if (k === 0 || !next) continue;
    if (smooth) g.quadraticCurveTo(x, y, (x + next[0]) / 2, (y + next[1]) / 2);
    else g.lineTo(x, y);
  }
  g.lineTo(R[0], R[1]);
  g.lineTo(B[0], B[1]);
  g.closePath();
}

function drawVoxels(g: Ctx, depths: number[]): void {
  const at = (i: number, j: number): number => (i < GRID && j < GRID ? (depths[i * GRID + j] ?? 0) : 0);
  const face = (pts: Pt[], idx: number, k: number, side: 0 | 1): void => {
    const base = stratum(k)[side];
    const shade = ((idx * 73 + k * 151) % 7) / 7 - 0.5;
    poly(g, pts, T(shade < 0 ? dk(base, -shade * 0.16) : lt(base, shade * 0.12)), 'rgba(50,30,45,.3)', 0.7);
  };
  for (const [i, j] of ORDER) {
    const x0 = -M + i * CELL;
    const y0 = -M + j * CELL;
    const x1 = x0 + CELL;
    const y1 = y0 + CELL;
    const idx = i * GRID + j;
    const depth = at(i, j);
    for (let k = at(i, j + 1); k < depth; k++) {
      const zt = SLAB_Z - k * VOXEL;
      const zb = zt - VOXEL;
      face([P(x0, y1, zb), P(x1, y1, zb), P(x1, y1, zt), P(x0, y1, zt)], idx, k, 0);
    }
    for (let k = at(i + 1, j); k < depth; k++) {
      const zt = SLAB_Z - k * VOXEL;
      const zb = zt - VOXEL;
      face([P(x1, y0, zb), P(x1, y1, zb), P(x1, y1, zt), P(x1, y0, zt)], idx, k, 1);
    }
  }
}

function drawEarth(g: Ctx, rock: Extract<Rock, { kind: 'roots' }>, night: number): void {
  const bottom = Math.max(...rock.rim.map(([, y]) => y));
  rimPath(g, rock.rim, true);
  const grad = g.createLinearGradient(0, L[1], 0, bottom);
  grad.addColorStop(0, T('#a5704c'));
  grad.addColorStop(0.55, T('#7d5240'));
  grad.addColorStop(1, T('#5a3b36'));
  g.fillStyle = grad;
  g.fill();

  g.save();
  rimPath(g, rock.rim, true);
  g.clip();
  g.fillStyle = 'rgba(40,15,35,.18)';
  g.fillRect(20, L[1], 200, 200);
  g.strokeStyle = T('#5b3a2c');
  g.lineWidth = 1.4;
  for (const { at, len, phase } of rock.roots) {
    g.beginPath();
    g.moveTo(at[0] - 18, at[1] - len * 0.5);
    g.quadraticCurveTo(at[0] + (phase - 0.5) * 30, at[1] - len * 0.2, at[0], at[1] + 4);
    g.stroke();
  }
  for (const [k, [x, y]] of rock.rim.entries()) {
    g.fillStyle = T(k % 2 ? '#b58a6a' : '#6a4a3e');
    g.beginPath();
    g.ellipse(x * 0.8, lerp(edgeY(x * 0.8), y, 0.55), 4 + (k % 3), 2.5, 0, 0, TAU);
    g.fill();
  }
  const [fx, fy] = rock.fall;
  g.fillStyle = T('#3e2a2c');
  g.beginPath();
  g.ellipse(fx, fy, 5, 3, 0, 0, TAU);
  g.fill();
  g.restore();

  g.strokeStyle = T('#6d4b37');
  g.lineCap = 'round';
  for (const { at, len, phase } of rock.roots) {
    const tip: Pt = [at[0] + (phase - 0.5) * 14, at[1] + len];
    g.lineWidth = 2.4;
    g.beginPath();
    g.moveTo(at[0], at[1]);
    g.quadraticCurveTo(at[0] - 6 + phase * 12, at[1] + len * 0.5, tip[0], tip[1]);
    g.stroke();
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(at[0] + (phase - 0.5) * 6, at[1] + len * 0.45);
    g.quadraticCurveTo(at[0] + 10 * (phase - 0.5), at[1] + len * 0.7, at[0] + 22 * (phase - 0.5), at[1] + len * 0.8);
    g.stroke();
  }

  const lamp = mix('#ffe9a8', '#ffcf66', night);
  for (const { at, len } of rock.lanterns) {
    const [x, y] = at;
    g.strokeStyle = T('#4a3a3c');
    g.lineWidth = 0.8;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x, y + len);
    g.stroke();
    g.globalCompositeOperation = 'lighter';
    glow(g, x, y + len + 5, 18, '#ffd36b', 0.15 + 0.4 * night);
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = T('#3f3346');
    g.fillRect(x - 3.5, y + len, 7, 2);
    g.fillRect(x - 3.5, y + len + 9, 7, 1.5);
    g.fillStyle = lamp;
    g.fillRect(x - 2.5, y + len + 2, 5, 7);
  }
  g.lineCap = 'butt';

  const grad2 = g.createLinearGradient(0, fy, 0, fy + 150);
  grad2.addColorStop(0, 'rgba(170,225,255,.85)');
  grad2.addColorStop(1, 'rgba(170,225,255,0)');
  g.fillStyle = grad2;
  g.fillRect(fx - 1.5, fy, 3, 150);
}

// A crystal: a six-sided prism seen from the side, lit on its left half.
function drawCrystal(g: Ctx, { at, angle, len, w }: Crystal, light: string, dark: string): void {
  g.save();
  g.translate(at[0], at[1]);
  g.rotate(angle);
  g.fillStyle = dark;
  g.beginPath();
  g.moveTo(0, -w / 2);
  g.lineTo(len * 0.75, -w / 2);
  g.lineTo(len, 0);
  g.lineTo(len * 0.75, w / 2);
  g.lineTo(0, w / 2);
  g.fill();
  g.fillStyle = light;
  g.beginPath();
  g.moveTo(0, -w / 2);
  g.lineTo(len * 0.75, -w / 2);
  g.lineTo(len, 0);
  g.lineTo(0, 0);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,.6)';
  g.fillRect(len * 0.15, -w * 0.3, len * 0.5, w * 0.12);
  g.restore();
}

function drawCliff(g: Ctx, rock: Extract<Rock, { kind: 'crystal' }>, night: number): void {
  const { rim } = rock;
  const bottom = Math.max(...rim.map(([, y]) => y));
  rimPath(g, rim, false);
  const grad = g.createLinearGradient(0, L[1], 0, bottom);
  grad.addColorStop(0, T('#97808a'));
  grad.addColorStop(0.6, T('#6b5a72'));
  grad.addColorStop(1, T('#463b58'));
  g.fillStyle = grad;
  g.fill();

  // Low-poly facets along the outline, lit from the left.
  const pts = [L, ...rim, R];
  for (const [k, p] of pts.entries()) {
    const q = pts[k + 1];
    if (!q) continue;
    const mid: Pt = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const inner: Pt = [mid[0] * 0.72, lerp(edgeY(mid[0] * 0.72), mid[1], 0.45)];
    const lit = (mid[0] < 0 ? 0.1 : -0.12) + ((k * 37) % 5) * 0.015;
    const c = T(lit > 0 ? lt('#7a6880', lit) : dk('#7a6880', -lit));
    poly(g, [p, q, inner], c, 'rgba(40,25,50,.25)', 0.6);
  }

  for (const { crystals, light, dark } of rock.clusters) {
    const [cx, cy] = crystals[0]?.at ?? [0, 0];
    g.globalCompositeOperation = 'lighter';
    glow(g, cx, cy, 36, light, 0.2 + 0.25 * night);
    g.globalCompositeOperation = 'source-over';
    for (const c of crystals) drawCrystal(g, c, light, dark);
  }
}

// The underside of the island; static, drawn into the office cache under the grass slab.
export function drawUnderside(g: Ctx, rock: Rock, night: number): void {
  if (rock.kind === 'voxel') drawVoxels(g, rock.depths);
  else if (rock.kind === 'roots') drawEarth(g, rock, night);
  else drawCliff(g, rock, night);
}

// The moving parts under an island, drawn each frame behind the cached rock: swaying vines, running water, bobbing stones.
export function drawUndersideLive(g: Ctx, rock: Rock, t: number, night: number): void {
  if (rock.kind === 'roots') {
    for (const { at, len, phase } of rock.vines) {
      const sway = Math.sin(t * 0.8 + phase * 6) * 5;
      const end: Pt = [at[0] + sway + 4 * (phase - 0.5), at[1] + len];
      g.strokeStyle = T('#4f8a3c');
      g.lineWidth = 1.3;
      g.beginPath();
      g.moveTo(at[0], at[1]);
      g.quadraticCurveTo(at[0] + sway * 0.4, at[1] + len * 0.6, end[0], end[1]);
      g.stroke();
      g.fillStyle = T('#6fbf4f');
      g.beginPath();
      for (let k = 1; k <= 4; k++) {
        const s = k / 4;
        const x = lerp(at[0], end[0], s * s) + (k % 2 ? 2.5 : -2.5);
        const y = lerp(at[1], end[1], s);
        g.ellipse(x, y, 2.6, 1.5, k % 2 ? 0.5 : -0.5, 0, TAU);
      }
      g.fill();
    }
    const [fx, fy] = rock.fall;
    g.strokeStyle = 'rgba(235,250,255,.7)';
    g.lineWidth = 1;
    g.setLineDash([6, 14]);
    g.lineDashOffset = -t * 40;
    g.beginPath();
    g.moveTo(fx, fy);
    g.lineTo(fx, fy + 120);
    g.stroke();
    g.setLineDash([]);
    return;
  }
  if (rock.kind !== 'crystal') return;
  for (const { at, size: s, phase, crystal } of rock.chunks) {
    const x = at[0];
    const y = at[1] + Math.sin(t * 1.1 + phase) * 3;
    poly(
      g,
      [
        [x - s, y],
        [x, y + s * 0.5],
        [x + s * 0.2, y + s * 1.5],
      ],
      T('#6b5a72'),
      'rgba(40,25,50,.3)',
      0.6,
    );
    poly(
      g,
      [
        [x + s, y],
        [x, y + s * 0.5],
        [x + s * 0.2, y + s * 1.5],
      ],
      T('#4e4160'),
      'rgba(40,25,50,.3)',
      0.6,
    );
    poly(
      g,
      [
        [x - s, y],
        [x, y - s * 0.5],
        [x + s, y],
        [x, y + s * 0.5],
      ],
      T('#8a7a8e'),
      'rgba(40,25,50,.3)',
      0.6,
    );
    if (!crystal) continue;
    g.globalCompositeOperation = 'lighter';
    glow(g, x, y - s * 0.4, s * 2.4, rock.light, 0.15 + 0.25 * night);
    g.globalCompositeOperation = 'source-over';
    drawCrystal(
      g,
      { at: [x - s * 0.2, y], angle: -Math.PI / 2 - 0.2, len: s * 1.2, w: s * 0.5 },
      rock.light,
      rock.dark,
    );
  }
}
