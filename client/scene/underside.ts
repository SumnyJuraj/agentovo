import { dk, lt, mix, T } from './color.ts';
import { glow } from './glow.ts';
import { type Ctx, M, N, P, type Pt, poly } from './iso.ts';
import { clamp, lerp, TAU } from './math.ts';

// The lower edges of the grass slab: its left, front and right corners.
const SLAB_Z = -16;
const L = P(-M, N + M, SLAB_Z);
const B = P(N + M, N + M, SLAB_Z);
const R = P(N + M, -M, SLAB_Z);

// The lowest room y a hanging part reaches: the cached layer ends at 370 and the info line sits at 372.
const FLOOR_Y = 360;

// The y of the slab's lower front edge above x.
const edgeY = (x: number): number => B[1] - (Math.abs(x) / R[0]) * (B[1] - R[1]);

type Strand = { at: Pt; len: number; phase: number };
// A hanging root: `lean` moves the tip sideways, `curl` bends the body and hooks the tip, `twig` is a side branch (-1, 0 or 1).
type Root = { at: Pt; len: number; lean: number; curl: number; w: number; twig: number; stone: boolean };
type Vine = Strand & { leaves: number; flower: boolean };
type Pebble = { at: Pt; r: number; c: string };
type Fall = { at: Pt; w: number };
type Crystal = { at: Pt; angle: number; len: number; w: number };
type Cluster = { crystals: Crystal[]; light: string; dark: string };
type Chunk = { at: Pt; size: number; phase: number; crystal: boolean };

// What hangs under an island. Each office gets one of two styles from its hash.
export type Rock =
  | {
      kind: 'roots';
      rim: Pt[];
      earth: Earth;
      bands: number[];
      inner: Strand[];
      roots: Root[];
      vines: Vine[];
      lanterns: Strand[];
      pebbles: Pebble[];
      clods: Chunk[];
      fall: Fall | null;
    }
  | { kind: 'crystal'; rim: Pt[]; clusters: Cluster[]; chunks: Chunk[]; light: string; dark: string };

const GEMS: [[string, string], ...[string, string][]] = [
  ['#cdb8ff', '#8a6ee0'],
  ['#a8f5ef', '#3fb5b0'],
  ['#ffc4e2', '#d26fa6'],
  ['#ffe0a3', '#d99a3a'],
  ['#b8d4ff', '#5a82d6'],
];

type Earth = readonly [string, string, string];

// Earth tones from the slab down: loam, red clay, dark soil, sandy soil.
const EARTHS: readonly [Earth, ...Earth[]] = [
  ['#a5704c', '#7d5240', '#5a3b36'],
  ['#b0684a', '#8a4a3c', '#5e3134'],
  ['#8c6650', '#644538', '#43302f'],
  ['#b98d5e', '#8d6448', '#5f4337'],
];

const PEBBLES = ['#b58a6a', '#6a4a3e', '#8f8796', '#a59a8a'] as const;

const pick = <V>(rand: () => number, list: readonly [V, ...V[]]): V =>
  list[Math.floor(rand() * list.length)] ?? list[0];

const int = (rand: () => number, lo: number, hi: number): number => lo + Math.floor(rand() * (hi - lo + 1));

// A point of the rim away from the corners.
const rimPoint = (rand: () => number, rim: Pt[]): Pt => rim[1 + Math.floor(rand() * (rim.length - 2))] ?? B;

// The point a fraction `s` of the way along the outline from the left corner to the right one.
function along(rim: Pt[], s: number): Pt {
  const pts = [L, ...rim, R];
  const f = clamp(s, 0, 1) * (pts.length - 1);
  const a = pts[Math.floor(f)] ?? L;
  const b = pts[Math.ceil(f)] ?? R;
  const u = f - Math.floor(f);
  return [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
}

// Points along the underside's outline between the left and right corners, `depth` below the front corner.
function makeRim(rand: () => number, depth: number, round: number, jitter: number, n: number): Pt[] {
  return Array.from({ length: n - 1 }, (_, k) => {
    const s = (k + 1) / n;
    const x = lerp(L[0], R[0], s) + (rand() - 0.5) * jitter;
    return [x, edgeY(x) + depth * Math.sin(Math.PI * s) ** round + (rand() - 0.5) * jitter];
  });
}

// An earth bowl: `skew` moves the deepest point left or right, `lobe` makes it pointed (< 0) or twin-bellied (> 0).
function makeBowl(rand: () => number): Pt[] {
  const depth = 58 + rand() * 50;
  const round = 0.45 + rand() * 0.7;
  const skew = 0.7 + rand() * 0.6;
  const lobe = (rand() - 0.5) * 0.6;
  const jitter = 4 + rand() * 10;
  const n = int(rand, 8, 14);
  return Array.from({ length: n - 1 }, (_, k) => {
    const s = (k + 1) / n;
    const u = s ** skew;
    const x = lerp(L[0], R[0], s) + (rand() - 0.5) * jitter;
    const sag = (Math.sin(Math.PI * u) ** round * (1 + lobe * Math.sin(3 * Math.PI * u))) / (1 + Math.abs(lobe));
    return [x, edgeY(x) + depth * sag + (rand() - 0.5) * jitter];
  });
}

export function makeRock(rand: () => number): Rock {
  return pick(rand, ['roots', 'crystal'] as const) === 'roots' ? makeRoots(rand) : makeCliff(rand);
}

// Roots and vines each gather around one spot of the rim; the spread is how far along the rim they scatter.
function makeRoots(rand: () => number): Rock {
  const rim = makeBowl(rand);
  const bottom = Math.max(...rim.map(([, y]) => y));
  const spot = (center: number, spread: number): Pt =>
    along(rim, clamp(center + (rand() * 2 - 1) * spread, 0.12, 0.88));
  // A point on the underside's face, a fraction `f` of the way from the slab down to the rim.
  const inside = (s: number, f: number): Pt => {
    const [x, y] = along(rim, s);
    return [x * 0.9, lerp(edgeY(x * 0.9), y, f)];
  };

  const rootAt = 0.25 + rand() * 0.5;
  const rootSpread = 0.1 + rand() * 0.35;
  const rootLen = 20 + rand() * 32;
  const curl = (rand() - 0.5) * 1.4;
  const roots = Array.from({ length: int(rand, 3, 9) }, (): Root => {
    const [x, y] = spot(rootAt, rootSpread);
    return {
      at: [x + (rand() - 0.5) * 8, y - 5],
      len: Math.min(rootLen * (0.5 + rand() * 0.9), FLOOR_Y - y),
      lean: (rand() - 0.5) * 0.5,
      curl: curl + (rand() - 0.5) * 0.8,
      w: 1.6 + rand() * 1.6,
      twig: rand() < 0.5 ? Math.sign(rand() - 0.5) : 0,
      stone: rand() < 0.15,
    };
  });

  const vineAt = rand();
  const vineSpread = 0.15 + rand() * 0.4;
  const vineLen = 24 + rand() * 46;
  const vines = Array.from({ length: int(rand, 2, 7) }, (): Vine => {
    const [x, y] = spot(vineAt, vineSpread);
    const len = Math.min(vineLen * (0.5 + rand() * 0.8), FLOOR_Y - y);
    return { at: [x, y - 6], len, phase: rand(), leaves: Math.max(2, Math.round(len / 11)), flower: rand() < 0.3 };
  });

  const lanterns = Array.from({ length: pick(rand, [0, 1, 1, 2, 2, 3]) }, (): Strand => {
    const [x, y] = spot(0.5, 0.38);
    return { at: [x, y - 6], len: 12 + rand() * 28, phase: 0 };
  });

  const inner = Array.from({ length: int(rand, 1, 5) }, (): Strand => {
    const [x, y] = spot(0.5, 0.4);
    return { at: [x, y], len: 20 + rand() * 30, phase: rand() };
  });

  const pebbles = Array.from(
    { length: int(rand, 3, 9) },
    (): Pebble => ({
      at: inside(0.08 + rand() * 0.84, 0.2 + rand() * 0.6),
      r: 2 + rand() * 3.5,
      c: pick(rand, PEBBLES),
    }),
  );

  const clods = Array.from(
    { length: pick(rand, [0, 0, 1, 2]) },
    (): Chunk => ({
      at: [(rand() - 0.5) * 220, Math.min(bottom + 18 + rand() * 30, FLOOR_Y - 8)],
      size: 4 + rand() * 5,
      phase: rand() * TAU,
      crystal: false,
    }),
  );

  return {
    kind: 'roots',
    rim,
    earth: pick(rand, EARTHS),
    bands: Array.from({ length: int(rand, 0, 2) }, () => 0.3 + rand() * 0.45),
    inner,
    roots,
    vines,
    lanterns,
    pebbles,
    clods,
    fall: rand() < 0.55 ? { at: inside(0.15 + rand() * 0.7, 0.1 + rand() * 0.35), w: 2 + rand() * 2.5 } : null,
  };
}

function makeCliff(rand: () => number): Rock {
  const rim = makeRim(rand, 70 + rand() * 35, 0.55 + rand() * 0.5, 10 + rand() * 10, int(rand, 7, 11));
  const bottom = Math.max(...rim.map(([, y]) => y));
  const [light, dark] = pick(rand, GEMS);
  // Clusters hang from the rim, the last one grows up out of the face.
  const count = int(rand, 3, 5);
  const clusters = Array.from({ length: count }, (_, c): Cluster => {
    const onRim = c < count - 1;
    const [x, y] = onRim ? rimPoint(rand, rim) : [(rand() - 0.5) * 140, edgeY(0) + 14 + rand() * 20];
    const out = onRim ? Math.PI / 2 + Math.atan2(-x, 220) : -Math.PI / 2 - 0.4 + rand() * 0.8;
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
  const chunkCount = int(rand, 2, 4);
  const chunks = Array.from(
    { length: chunkCount },
    (_, c): Chunk => ({
      at: [(c - (chunkCount - 1) / 2) * 60 + (rand() - 0.5) * 30, Math.min(bottom + 20 + rand() * 30, FLOOR_Y - 20)],
      size: 7 + rand() * 7,
      phase: rand() * TAU,
      crystal: rand() < 0.5,
    }),
  );
  return { kind: 'crystal', rim, clusters, chunks, light, dark };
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

// A hanging root, thicker where it leaves the earth; a strong curl hooks its tip.
function drawRoot(g: Ctx, { at: [x, y], len, lean, curl, w, twig, stone }: Root, color: string): void {
  const tip: Pt = [x + lean * len, y + len];
  const bend = curl * len * 0.5;
  const c1: Pt = [x + bend, y + len * 0.35];
  const c2: Pt = [tip[0] - bend, y + len * 0.7];
  const at = (t: number): Pt => {
    const s = 1 - t;
    const k = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t] as const;
    return [
      k[0] * x + k[1] * c1[0] + k[2] * c2[0] + k[3] * tip[0],
      k[0] * y + k[1] * c1[1] + k[2] * c2[1] + k[3] * tip[1],
    ];
  };
  const hook = Math.abs(curl) > 0.35 ? 2 + Math.abs(curl) * 3 : 0;

  g.strokeStyle = color;
  g.lineWidth = w * 0.8;
  g.beginPath();
  g.moveTo(x, y);
  g.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], tip[0], tip[1]);
  if (hook) g.arc(tip[0], tip[1] + hook, hook, -Math.PI / 2, -Math.PI / 2 + Math.sign(curl) * 4, curl < 0);
  g.stroke();

  const base = at(0.3);
  g.lineWidth = w * 1.5;
  g.beginPath();
  g.moveTo(x, y);
  g.quadraticCurveTo(x + bend * 0.4, y + len * 0.15, base[0], base[1]);
  g.stroke();

  if (twig) {
    const [tx, ty] = at(0.45);
    g.lineWidth = w * 0.5;
    g.beginPath();
    g.moveTo(tx, ty);
    g.quadraticCurveTo(tx + twig * len * 0.25, ty + len * 0.05, tx + twig * len * 0.35, ty + len * 0.3);
    g.stroke();
  }

  if (!stone) return;
  const sx = tip[0];
  const sy = tip[1] + 3 + hook * 2;
  poly(
    g,
    [
      [sx - 4, sy - 1],
      [sx, sy - 4],
      [sx + 4, sy],
      [sx + 1, sy + 4],
    ],
    T('#8f8796'),
    'rgba(40,25,50,.35)',
    0.6,
  );
}

function drawEarth(g: Ctx, rock: Extract<Rock, { kind: 'roots' }>, night: number): void {
  const { rim, earth } = rock;
  const bottom = Math.max(...rim.map(([, y]) => y));
  rimPath(g, rim, true);
  const grad = g.createLinearGradient(0, L[1], 0, bottom);
  grad.addColorStop(0, T(earth[0]));
  grad.addColorStop(0.55, T(earth[1]));
  grad.addColorStop(1, T(earth[2]));
  g.fillStyle = grad;
  g.fill();

  g.save();
  rimPath(g, rim, true);
  g.clip();
  g.fillStyle = 'rgba(40,15,35,.18)';
  g.fillRect(20, L[1], 200, 200);

  // Strata that follow the bowl.
  g.strokeStyle = 'rgba(40,15,35,.16)';
  g.lineWidth = 3;
  for (const f of rock.bands) {
    g.beginPath();
    for (let k = 0; k <= 24; k++) {
      const [x, y] = along(rim, k / 24);
      g.lineTo(x, lerp(edgeY(x), y, f));
    }
    g.stroke();
  }

  g.strokeStyle = T(dk(earth[1], 0.2));
  g.lineWidth = 1.4;
  for (const { at, len, phase } of rock.inner) {
    g.beginPath();
    g.moveTo(at[0] - 18, at[1] - len * 0.5);
    g.quadraticCurveTo(at[0] + (phase - 0.5) * 30, at[1] - len * 0.2, at[0], at[1] + 4);
    g.stroke();
  }
  for (const { at, r, c } of rock.pebbles) {
    g.fillStyle = T(c);
    g.beginPath();
    g.ellipse(at[0], at[1], r, r * 0.6, 0, 0, TAU);
    g.fill();
  }
  if (rock.fall) {
    const { at, w } = rock.fall;
    g.fillStyle = T(dk(earth[2], 0.3));
    g.beginPath();
    g.ellipse(at[0], at[1], w + 3, 3, 0, 0, TAU);
    g.fill();
  }
  g.restore();

  const rootColor = T(mix(earth[1], '#3a2a22', 0.25));
  g.lineCap = 'round';
  for (const root of rock.roots) drawRoot(g, root, rootColor);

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

  if (!rock.fall) return;
  const [fx, fy] = rock.fall.at;
  const fw = rock.fall.w;
  const grad2 = g.createLinearGradient(0, fy, 0, fy + 150);
  grad2.addColorStop(0, 'rgba(170,225,255,.85)');
  grad2.addColorStop(1, 'rgba(170,225,255,0)');
  g.fillStyle = grad2;
  g.fillRect(fx - fw / 2, fy, fw, 150);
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
  if (rock.kind === 'roots') drawEarth(g, rock, night);
  else drawCliff(g, rock, night);
}

const vineEnd = ({ at, len, phase }: Vine, t: number): Pt => [
  at[0] + Math.sin(t * 0.8 + phase * 6) * 5 + 4 * (phase - 0.5),
  at[1] + len,
];

function drawRootsLive(g: Ctx, rock: Extract<Rock, { kind: 'roots' }>, t: number): void {
  g.strokeStyle = T('#4f8a3c');
  g.lineWidth = 1.3;
  g.beginPath();
  for (const v of rock.vines) {
    const end = vineEnd(v, t);
    g.moveTo(v.at[0], v.at[1]);
    g.quadraticCurveTo((v.at[0] + end[0]) / 2, v.at[1] + v.len * 0.6, end[0], end[1]);
  }
  g.stroke();

  g.fillStyle = T('#6fbf4f');
  g.beginPath();
  for (const v of rock.vines) {
    const end = vineEnd(v, t);
    for (let k = 1; k <= v.leaves; k++) {
      const s = k / v.leaves;
      const x = lerp(v.at[0], end[0], s * s) + (k % 2 ? 2.5 : -2.5);
      const y = lerp(v.at[1], end[1], s);
      const rot = k % 2 ? 0.5 : -0.5;
      g.moveTo(x + 2.6 * Math.cos(rot), y + 2.6 * Math.sin(rot));
      g.ellipse(x, y, 2.6, 1.5, rot, 0, TAU);
    }
  }
  g.fill();

  g.fillStyle = T('#ffb3d1');
  g.beginPath();
  for (const v of rock.vines) {
    if (!v.flower) continue;
    const [x, y] = vineEnd(v, t);
    g.moveTo(x + 2.4, y + 2);
    g.arc(x, y + 2, 2.4, 0, TAU);
  }
  g.fill();

  for (const { at, size: s, phase } of rock.clods) {
    const x = at[0];
    const y = at[1] + Math.sin(t * 1.1 + phase) * 3;
    poly(
      g,
      [
        [x - s, y],
        [x + s, y],
        [x + s * 0.3, y + s * 1.4],
      ],
      T(rock.earth[1]),
      'rgba(40,15,35,.3)',
      0.6,
    );
    g.fillStyle = T('#6fae4a');
    g.beginPath();
    g.ellipse(x, y, s, s * 0.4, 0, 0, TAU);
    g.fill();
  }

  if (!rock.fall) return;
  const [fx, fy] = rock.fall.at;
  g.strokeStyle = 'rgba(235,250,255,.7)';
  g.lineWidth = 1;
  g.setLineDash([6, 14]);
  g.lineDashOffset = -t * 40;
  g.beginPath();
  g.moveTo(fx, fy);
  g.lineTo(fx, fy + 120);
  g.stroke();
  g.setLineDash([]);
}

function drawCliffLive(g: Ctx, rock: Extract<Rock, { kind: 'crystal' }>, t: number, night: number): void {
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

// The moving parts under an island, drawn each frame behind the cached rock: swaying vines, running water, bobbing stones.
export function drawUndersideLive(g: Ctx, rock: Rock, t: number, night: number): void {
  if (rock.kind === 'roots') drawRootsLive(g, rock, t);
  else drawCliffLive(g, rock, t, night);
}
