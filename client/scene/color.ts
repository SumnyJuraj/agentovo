export type HexColor = `#${string}`;

type Rgb = [number, number, number];

const rgbCache = new Map<string, Rgb>();

function hex2rgb(hex: string): Rgb {
  const hit = rgbCache.get(hex);
  if (hit) return hit;
  if (!/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(hex)) throw new Error(`Invalid hex color: ${hex}`);
  let h = hex.slice(1);
  if (h.length === 3) h = `${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`;
  const n = Number.parseInt(h, 16);
  const rgb: Rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  if (rgbCache.size > 4096) rgbCache.clear();
  rgbCache.set(hex, rgb);
  return rgb;
}

const rgb2hex = (r: number, g: number, b: number): HexColor =>
  `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;

const mixCache = new Map<string, string>();

// Mixes two hex colors. `t` is rounded to 1/50 so the cache stays small.
export function mix(a: string, b: string, t: number): string {
  const k = Math.round(t * 50) / 50;
  if (k <= 0) return a;
  if (k >= 1) return b;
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

export function hsl(hue: number, sat: number, light: number): HexColor {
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
