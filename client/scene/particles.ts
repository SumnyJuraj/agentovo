import { QUALITY, type Quality } from '../quality.ts';
import type { VisualAct } from '../rooms.ts';
import type { Facing } from '../stations.ts';
import type { Tier } from './claude.ts';
import { type HexColor, hsl, rgba } from './color.ts';
import { glow, star4 } from './glow.ts';
import { type Ctx, P, SANS } from './iso.ts';
import { TAU } from './math.ts';

type Particle = {
  type: 'text' | 'puff' | 'spark' | 'paper';
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  grav?: number;
  life?: number;
  size?: number;
  color?: HexColor;
  text?: string;
};

type Live = Required<Particle> & { age: number };

// Particles of one office and the timers of its emitters.
export type Fx = { particles: Live[]; timers: Map<string, number> };

export const createFx = (): Fx => ({ particles: [], timers: new Map() });

export function emit(fx: Fx, p: Particle): void {
  if (fx.particles.length >= 180) return;
  fx.particles.push({ vx: 0, vy: -10, grav: 0, life: 1.5, size: 6, color: '#ffffff', text: '', ...p, age: 0 });
}

// True once per `interval` seconds for the emitter `key`.
function every(fx: Fx, key: string, dt: number, interval: number): boolean {
  const acc = (fx.timers.get(key) ?? 0) + dt;
  fx.timers.set(key, acc % interval);
  return acc >= interval;
}

function particleAlpha(p: Live): [number, number] {
  const k = p.age / p.life;
  return [k, k < 0.15 ? k / 0.15 : 1 - ((k - 0.15) / 0.85) ** 2];
}

// Advances all particles in `fx`, removing expired ones.
export function stepParticles(fx: Fx, dt: number, quality: Quality): void {
  const ps = fx.particles;
  const sparks = QUALITY[quality].sparkRate > 0;
  for (let i = ps.length - 1; i >= 0; i--) {
    const p = ps[i];
    if (!p) continue;
    p.age += dt;
    if (p.age >= p.life || (!sparks && p.type === 'spark')) {
      ps.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += p.grav * dt;
  }
}

// Draws non-additive particles in source-over mode.
export function drawParticles(g: Ctx, fx: Fx): void {
  const ps = fx.particles;
  for (let i = ps.length - 1; i >= 0; i--) {
    const p = ps[i];
    if (!p || p.type === 'spark') continue;
    const [k, a] = particleAlpha(p);
    switch (p.type) {
      case 'text':
        g.font = `600 ${p.size}px ${SANS}`;
        g.textAlign = 'center';
        g.fillStyle = rgba(p.color, a);
        g.fillText(p.text, p.x + Math.sin(p.age * 3 + p.size) * 3, p.y);
        break;
      case 'puff':
        g.fillStyle = rgba(p.color, a * 0.6);
        g.beginPath();
        g.arc(p.x, p.y, p.size * (0.6 + k * 1.2), 0, TAU);
        g.fill();
        break;
      case 'paper':
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.age * 3 + p.size);
        g.fillStyle = rgba(p.color, a);
        g.fillRect(-3, -2, 6, 4);
        g.restore();
        break;
    }
  }
}

// Draws additive spark particles; caller sets the `'lighter'` composite mode.
export function drawSparks(g: Ctx, fx: Fx): void {
  const ps = fx.particles;
  for (let i = ps.length - 1; i >= 0; i--) {
    const p = ps[i];
    if (p?.type !== 'spark') continue;
    const [k, a] = particleAlpha(p);
    glow(g, p.x, p.y, p.size * 2.4, p.color, a * 0.5);
    star4(g, p.x, p.y, p.size * (1 - k * 0.5), p.color, a);
  }
}

const GLYPHS = ['{ }', '</>', '=>', '( )', ';', '#', 'fn', '01', '[ ]', '::', '&&', '++', 'λ', '✓'];
const PROSE = ['Aa', '¶', '—', '“ ”', '§'];
// What floats up from the terminal per command class; watching and stopping show nothing.
const TERMINAL_SIGNS: Partial<Record<Extract<VisualAct, { kind: 'terminal' }>['variant'], string[]>> = {
  test: ['✓'],
  lint: ['✓'],
  db: ['▦'],
  push: ['↑'],
  deploy: ['↑'],
  git: ['⎇', '*'],
  watch: [],
  stop: [],
};
const COMMAND_SIGNS = ['$', '>_', '{}', '01', '|'];

const pick = <T>(list: readonly T[]): T | undefined => list[Math.floor(Math.random() * list.length)];

type Emitter = {
  act: VisualAct;
  walking: boolean;
  face: Facing;
  asleep: boolean;
  tier: Tier;
};

type Emission = { fx: Fx; dt: number; hx: number; hy: number; sparks: boolean };
const r = Math.random;

function modelParticles({ fx, dt, hx, hy, sparks }: Emission, { tier, act, asleep }: Emitter): void {
  // Embers rise from the warm aura of the larger Claude looks, only while awake.
  const embers = sparks && tier.aura > 0 && !asleep;
  if (embers && tier.lvl >= 4 && every(fx, 'ember', dt, 0.09)) {
    const color = r() < 0.6 ? '#ffb347' : '#ff6a2a';
    emit(fx, {
      type: 'spark',
      x: hx + (r() - 0.5) * 26,
      y: hy + 6 - r() * 20,
      vx: (r() - 0.5) * 8,
      vy: -18 - r() * 18,
      life: 1.3,
      size: 1.2 + r() * 1.3,
      color,
    });
  }
  if (embers && tier.lvl === 3 && every(fx, 'ember', dt, 0.4)) {
    emit(fx, { type: 'spark', x: hx + (r() - 0.5) * 20, y: hy - 4, vy: -14, life: 1.1, size: 1.1, color: '#ff8a4a' });
  }
  if (act.kind === 'idle' && act.variant === 'celebrate' && every(fx, 'confetti', dt, 0.05)) {
    emit(fx, {
      type: 'paper',
      x: hx + (r() - 0.5) * 30,
      y: hy - 30,
      vx: (r() - 0.5) * 70,
      vy: -40 - r() * 30,
      grav: 120,
      life: 1.6,
      size: r() * 3,
      color: hsl(r() * 360, 85, 65),
    });
  }
  if (tier.lvl === 1 && every(fx, 'petal', dt, 1.6)) {
    emit(fx, {
      type: 'text',
      text: '✿',
      x: hx + (r() - 0.5) * 16,
      y: hy - 18,
      vx: 4,
      vy: -8,
      life: 2,
      size: 6,
      color: '#ff9cc2',
    });
  }
}

// Effects per model look and per activity. (hx, hy) is the middle of the character's body.
export function emitters(fx: Fx, e: Emitter, dt: number, hx: number, hy: number, quality: Quality): void {
  const { particleRate, sparkRate } = QUALITY[quality];
  const sparks = sparkRate > 0;
  dt *= particleRate;
  const emission = { fx, dt, hx, hy, sparks };
  modelParticles(emission, e);
  if (e.walking) return;
  const { kind, variant } = e.act;
  if (kind === 'coding' && every(fx, 'glyph', dt, 0.28)) codingParticles(emission, variant);
  if (kind === 'reading' && variant === 'image') {
    if (sparks && every(fx, 'view', dt, 0.3)) {
      const [ex, ey] = P(9.3, 3.75, 34);
      emit(fx, {
        type: 'spark',
        x: ex + (r() - 0.5) * 16,
        y: ey - r() * 16,
        vy: -10,
        life: 1.2,
        size: 1.8,
        color: hsl(r() * 360, 80, 75),
      });
    }
  } else if ((kind === 'reading' || (sparks && kind === 'searching')) && every(fx, 'read', dt, 0.45)) {
    const search = kind === 'searching';
    const text = pick([...'abcxyz?']) ?? '?';
    emit(fx, {
      type: search ? 'spark' : 'text',
      text,
      x: hx + (r() - 0.5) * 20,
      y: hy + 10,
      vx: (r() - 0.5) * 6,
      vy: -14,
      life: 1.6,
      size: search ? 2.2 : 6,
      color: search ? '#fff3a0' : '#8a6c9a',
    });
  }
  if (sparks && kind === 'web' && every(fx, 'web', dt, 0.35)) webParticles(emission, variant);
  if (kind === 'terminal' && every(fx, 'term', dt, 0.45)) terminalParticles(emission, variant);
  if (kind === 'planning' && every(fx, 'chalk', dt, 0.3)) {
    emit(fx, {
      type: 'puff',
      x: hx + 16,
      y: hy - 6,
      vx: (r() - 0.5) * 6,
      vy: 8,
      life: 0.9,
      size: 1.2,
      color: '#ffffff',
    });
  }
  if (sparks && kind === 'magic' && every(fx, 'magic', dt, 0.12)) {
    const [px, py] = P(9.1, 0, 42);
    const ang = r() * TAU;
    const color = r() < 0.5 ? '#d7b8ff' : '#9ff3ee';
    emit(fx, {
      type: 'spark',
      x: px + Math.cos(ang) * 6,
      y: py + Math.sin(ang) * 10,
      vx: Math.cos(ang) * 22 - 8,
      vy: Math.sin(ang) * 14 + 6,
      life: 1.4,
      size: 1.8 + r() * 1.5,
      color,
    });
  }
  if (sparks && kind === 'summon' && every(fx, 'summon', dt, 0.15)) {
    const ang = r() * TAU;
    const [cx, cy] = P(5 + Math.cos(ang) * 1.75, 5.4 + Math.sin(ang) * 1.75);
    emit(fx, { type: 'spark', x: cx, y: cy, vy: -20 - r() * 10, life: 1.5, size: 1.6, color: '#d7b8ff' });
  }
  if (e.asleep && every(fx, 'z', dt, 0.9)) {
    emit(fx, {
      type: 'text',
      text: 'Z',
      x: hx + 8,
      y: hy - 14,
      vx: 8,
      vy: -11,
      life: 2.6,
      size: 7 + r() * 4,
      color: '#cfd8ff',
    });
  }
  if (kind === 'compact' && every(fx, 'dust', dt, 0.18)) compactParticles(emission, e.face);
  if (sparks && kind === 'thinking' && every(fx, 'think', dt, 0.28)) {
    const ang = r() * TAU;
    emit(fx, {
      type: 'spark',
      x: hx + Math.cos(ang) * 18,
      y: hy - 14 + Math.sin(ang) * 5,
      vy: -10,
      life: 1.3,
      size: 1.9,
      color: '#fff3a0',
    });
  }
}

function codingParticles({ fx }: Emission, variant: Extract<VisualAct, { kind: 'coding' }>['variant']): void {
  const [mx, my] = P(0.3, 5.3, 86);
  const text = pick(variant === 'docs' ? PROSE : GLYPHS) ?? '';
  emit(fx, {
    type: 'text',
    text,
    x: mx + r() * 14,
    y: my,
    vx: 6 + r() * 8,
    vy: -16 - r() * 8,
    life: 2.4,
    size: 7 + r() * 3,
    color: hsl(r() * 360, 75, 72),
  });
}

function webParticles({ fx }: Emission, variant: Extract<VisualAct, { kind: 'web' }>['variant']): void {
  const [bx, by] = variant === 'fetch' ? P(2.42, 0.92, 52) : P(4.35, 0.6, 76);
  const color = r() < 0.5 ? '#bfe3ff' : '#fff3a0';
  emit(fx, {
    type: 'spark',
    x: bx + (r() - 0.5) * 8,
    y: by,
    vx: (r() - 0.3) * 10,
    vy: -12 - r() * 10,
    life: 1.8,
    size: 2 + r() * 1.5,
    color,
  });
}

function terminalParticles({ fx }: Emission, variant: Extract<VisualAct, { kind: 'terminal' }>['variant']): void {
  const [sx, sy] = P(0.3, 5.3, 86);
  const text = pick(TERMINAL_SIGNS[variant] ?? COMMAND_SIGNS);
  if (text) {
    emit(fx, {
      type: 'text',
      text,
      x: sx + r() * 10,
      y: sy,
      vx: 4 + r() * 6,
      vy: -14 - r() * 6,
      life: 2,
      size: 7,
      color: '#7dffa8',
    });
  }
}

function compactParticles({ fx, hx, hy }: Emission, face: Facing): void {
  emit(fx, {
    type: 'puff',
    x: hx + 18 * face,
    y: hy + 36,
    vx: (r() - 0.5) * 20,
    vy: -8,
    life: 1.2,
    size: 3 + r() * 3,
    color: '#e8d8c8',
  });
  if (r() < 0.3) {
    emit(fx, {
      type: 'paper',
      x: hx + (r() - 0.5) * 40,
      y: hy + 30,
      vx: (r() - 0.5) * 20,
      vy: -20,
      grav: 30,
      life: 1.4,
      size: r() * 3,
      color: '#fffaf0',
    });
  }
}
