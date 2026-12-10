import { mix, rgba } from './color.ts';
import { clamp, rng, TAU } from './math.ts';
import type { Sky } from './sky.ts';

const WORD = 'Agentovo';
// The letters are sampled from text in a canvas this tall, in pixels, on a grid of this step.
const SAMPLE = 120;
const STEP = 5;
const FONT = `800 ${SAMPLE * 0.68}px ui-rounded, "Arial Rounded MT Bold", "Nunito", system-ui, sans-serif`;
const SPACING = `${SAMPLE * 0.06}px`;
// Seconds per round of the word blowing apart and gathering again.
const CYCLE = 80;

// One puff of the lettering, in units of the word height around the word's middle. `wind` and `lift` are how far
// it drifts while the word blows apart.
type Puff = { x: number; y: number; r: number; p: number; wind: number; lift: number };
type Lettering = { puffs: Puff[]; aspect: number };

let lettering: Lettering | null = null;
const calmWords = new Map<string, OffscreenCanvas>();

// Puffs on a jittered grid inside the letters; puffs on a top edge are larger, for the bumpy top of a cloud.
function sample(): Lettering {
  const probe = new OffscreenCanvas(1, 1).getContext('2d');
  if (!probe) throw new Error('2d context unavailable');
  probe.font = FONT;
  probe.letterSpacing = SPACING;
  const w = Math.ceil(probe.measureText(WORD).width) + 4 * STEP;
  const c = new OffscreenCanvas(w, SAMPLE);
  const g = c.getContext('2d');
  if (!g) throw new Error('2d context unavailable');
  g.font = FONT;
  g.letterSpacing = SPACING;
  g.fillText(WORD, 2 * STEP, SAMPLE * 0.72);
  const data = g.getImageData(0, 0, w, SAMPLE).data;
  const inside = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < w && y < SAMPLE && (data[(Math.round(y) * w + Math.round(x)) * 4 + 3] ?? 0) > 128;
  const rand = rng(11);
  const puffs: Puff[] = [];
  for (let y = STEP / 2; y < SAMPLE; y += STEP) {
    for (let x = STEP / 2; x < w; x += STEP) {
      const px = x + (rand() - 0.5) * STEP * 0.5;
      const py = y + (rand() - 0.5) * STEP * 0.5;
      if (!inside(px, py)) continue;
      const top = !inside(px, py - STEP);
      puffs.push({
        x: (px - w / 2) / SAMPLE,
        y: (py - SAMPLE / 2) / SAMPLE,
        r: ((0.65 + rand() * 0.2) * STEP * (top ? 1.2 : 1)) / SAMPLE,
        p: rand() * TAU,
        wind: 0.5 + rand() * 1.4,
        lift: (rand() - 0.5) * 0.7,
      });
    }
  }
  return { puffs, aspect: w / SAMPLE };
}

const smooth = (v: number): number => {
  const t = clamp(v, 0, 1);
  return t * t * (3 - 2 * t);
};

// How far the word is blown apart at a point of its cycle: calm most of the time, then a gust and a slow gathering.
const scatterAt = (u: number): number => smooth((u - 0.7) / 0.1) * (1 - smooth((u - 0.86) / 0.14));

// "Agentovo" in soft cloud letters high in the far sky. The puffs bob a little, and every `CYCLE` seconds a gust
// blows the word apart from left to right and it gathers again. `still` keeps it calm and whole.
export function drawCloudWord(g: CanvasRenderingContext2D, t: number, w: number, h: number, sky: Sky, still: boolean) {
  lettering ??= sample();
  const { puffs, aspect } = lettering;
  const unit = Math.min(w * 0.5, 820) / aspect;
  const cx = w / 2 + (still ? 0 : Math.sin(t * 0.05) * w * 0.01);
  const cy = Math.max(h * 0.17, unit * 0.75);
  const u = (t / CYCLE) % 1;
  const body = mix('#ffffff', '#a39bd0', sky.night * 0.75);
  const passes: [string, number][] = [
    [mix(body, '#8a83c0', 0.45), 0.45],
    [body, 0],
  ];
  if (still) {
    const key = `${Math.ceil(unit)}:${Math.ceil(unit * aspect)}:${Math.ceil(sky.night * 20)}`;
    let canvas = calmWords.get(key);
    if (!canvas) {
      canvas = new OffscreenCanvas(Math.ceil(unit * aspect + unit * 0.1), Math.ceil(unit * 1.2));
      const cg = canvas.getContext('2d');
      if (!cg) throw new Error('2d context unavailable');
      const x0 = canvas.width / 2;
      const y0 = canvas.height / 2;
      for (const [color, drop] of passes) {
        cg.fillStyle = rgba(color, 0.8 - sky.night * 0.4);
        cg.beginPath();
        for (const q of puffs) {
          const x = x0 + q.x * unit;
          const r = q.r * unit;
          const y = y0 + q.y * unit + r * drop;
          cg.moveTo(x + r, y);
          cg.arc(x, y, r, 0, TAU);
        }
        cg.fill();
      }
      calmWords.set(key, canvas);
      if (calmWords.size > 8) calmWords.delete(calmWords.keys().next().value ?? key);
    }
    g.drawImage(canvas, cx - canvas.width / 2, cy - canvas.height / 2);
    return;
  }
  for (const [color, drop] of passes) {
    g.fillStyle = rgba(color, 0.8 - sky.night * 0.4);
    g.beginPath();
    for (const q of puffs) {
      const s = still ? 0 : scatterAt(u - (q.x + aspect / 2) * 0.012);
      const wob = still ? 0 : 0.012;
      const x = cx + (q.x + s * q.wind + Math.sin(t * 0.3 + q.p) * wob) * unit;
      const r = q.r * (1 - 0.35 * s) * unit;
      const y = cy + (q.y + s * q.lift + Math.cos(t * 0.23 + q.p) * wob) * unit + r * drop;
      g.moveTo(x + r, y);
      g.arc(x, y, r, 0, TAU);
    }
    g.fill();
  }
}
