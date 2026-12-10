type Rgb = [number, number, number];

function hex2rgb(hex: string): Rgb {
  let h = hex.slice(1);
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  const n = Number.parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const rgb2hex = (r: number, g: number, b: number): string =>
  `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;

const mixCache = new Map<string, string>();

// Mixes two hex colors. `t` is rounded to 1/50 so the cache stays small.
export function mix(a: string, b: string, t: number): string {
  const k = Math.round(t * 50) / 50;
  if (k <= 0) return a;
  const key = a + b + k;
  const hit = mixCache.get(key);
  if (hit) return hit;
  const [ar, ag, ab] = hex2rgb(a);
  const [br, bg, bb] = hex2rgb(b);
  const v = rgb2hex(Math.round(ar + (br - ar) * k), Math.round(ag + (bg - ag) * k), Math.round(ab + (bb - ab) * k));
  if (mixCache.size > 8000) mixCache.clear();
  mixCache.set(key, v);
  return v;
}

export const lt = (c: string, t: number): string => mix(c, '#ffffff', t);
export const dk = (c: string, t: number): string => mix(c, '#1a0f24', t);

export function hsl(hue: number, sat: number, light: number): string {
  const h = ((hue % 360) + 360) % 360;
  const s = sat / 100;
  const l = light / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return rgb2hex(Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255));
}

export function rgba(hex: string, a: number): string {
  const [r, g, b] = hex2rgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

// Light of the scene: 0 is day, 1 is night. The frame sets it before drawing.
export const light = { night: 0 };

// Darkens an interior color by the night level.
export const T = (c: string): string => mix(c, '#2b2858', light.night * 0.3);
