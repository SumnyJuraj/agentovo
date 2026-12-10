import type { Activity, Effort } from '../../shared/village.ts';
import { hsl, rgba } from './color.ts';
import { glow, star4 } from './glow.ts';
import { type Ctx, P, SANS } from './iso.ts';
import { TAU } from './math.ts';

export type Particle = {
  type: 'text' | 'puff' | 'spark' | 'bubble' | 'paper';
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  grav?: number;
  life?: number;
  size?: number;
  color?: string;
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
  fx.timers.set(key, acc >= interval ? 0 : acc);
  return acc >= interval;
}

export function drawParticles(g: Ctx, fx: Fx, dt: number): void {
  const ps = fx.particles;
  for (let i = ps.length - 1; i >= 0; i--) {
    const p = ps[i];
    if (!p) continue;
    p.age += dt;
    if (p.age >= p.life) {
      ps.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += p.grav * dt;
    const k = p.age / p.life;
    const a = k < 0.15 ? k / 0.15 : 1 - ((k - 0.15) / 0.85) ** 2;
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
      case 'spark':
        g.globalCompositeOperation = 'lighter';
        glow(g, p.x, p.y, p.size * 2.4, p.color, a * 0.5);
        star4(g, p.x, p.y, p.size * (1 - k * 0.5), p.color, a);
        g.globalCompositeOperation = 'source-over';
        break;
      case 'bubble':
        g.strokeStyle = rgba(p.color, a);
        g.lineWidth = 0.9;
        g.beginPath();
        g.arc(p.x + Math.sin(p.age * 6) * 1.5, p.y, p.size, 0, TAU);
        g.stroke();
        break;
      case 'paper':
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.age * 3 + p.size);
        g.fillStyle = rgba('#fffaf0', a);
        g.fillRect(-3, -2, 6, 4);
        g.restore();
        break;
    }
  }
}

const GLYPHS = ['{ }', '</>', '=>', '( )', ';', '#', 'fn', '01', '[ ]', '::', '&&', '++', 'λ', '✓'];
const EFFORT_LEVEL: Record<Effort, number> = { low: 1, medium: 2, high: 3, xhigh: 4, max: 5 };
export const EFFORT_COLOR: Record<Effort, string> = {
  low: '#8fd16b',
  medium: '#ffd36b',
  high: '#ff9a4a',
  xhigh: '#ff5a6a',
  max: '#c77dff',
};
export const effortLevel = (e: Effort): number => EFFORT_LEVEL[e];

const pick = <T>(list: readonly T[]): T | undefined => list[Math.floor(Math.random() * list.length)];

export type Emitter = {
  act: Pick<Activity, 'kind' | 'variant'>;
  walking: boolean;
  face: number;
  asleep: boolean;
  tier: number;
  effort: Effort | null;
};

// Effects per model look and per activity. (hx, hy) is the middle of the character's body.
export function emitters(fx: Fx, e: Emitter, dt: number, hx: number, hy: number): void {
  const r = Math.random;
  if (e.tier >= 4 && every(fx, 'ember', dt, 0.09)) {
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
  if (e.tier === 3 && every(fx, 'ember', dt, 0.4)) {
    emit(fx, { type: 'spark', x: hx + (r() - 0.5) * 20, y: hy - 4, vy: -14, life: 1.1, size: 1.1, color: '#ff8a4a' });
  }
  if (e.tier === 1 && every(fx, 'petal', dt, 1.6)) {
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
  if (e.walking) return;
  const { kind, variant } = e.act;
  if (kind === 'coding' && every(fx, 'glyph', dt, 0.28)) {
    const [mx, my] = P(0.3, 5.3, 86);
    const text = pick(GLYPHS) ?? '{ }';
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
  if ((kind === 'reading' || kind === 'searching') && every(fx, 'read', dt, 0.45)) {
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
  if (kind === 'web' && every(fx, 'web', dt, 0.35)) {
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
  if (kind === 'terminal') {
    if (every(fx, 'steam', dt, 0.32)) {
      const [sx, sy] = P(0.4, 7.85, 104);
      emit(fx, {
        type: 'puff',
        x: sx,
        y: sy,
        vx: 4 + r() * 4,
        vy: -14,
        life: 2.2,
        size: 4 + r() * 2,
        color: '#ffffff',
      });
    }
    if (every(fx, 'hit', dt, 0.7)) {
      for (let k = 0; k < 4; k++) {
        emit(fx, {
          type: 'spark',
          x: hx - 14 * (e.face < 0 ? 1 : -1),
          y: hy + 14,
          vx: (r() - 0.5) * 50,
          vy: -30 - r() * 20,
          grav: 90,
          life: 0.6,
          size: 1.6,
          color: '#ffd36b',
        });
      }
    }
  }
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
  if (kind === 'magic' && every(fx, 'magic', dt, 0.12)) {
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
  if (kind === 'summon' && every(fx, 'summon', dt, 0.15)) {
    const ang = r() * TAU;
    const [cx, cy] = P(5 + Math.cos(ang) * 1.75, 5.4 + Math.sin(ang) * 1.75);
    emit(fx, { type: 'spark', x: cx, y: cy, vy: -20 - r() * 10, life: 1.5, size: 1.6, color: '#d7b8ff' });
  }
  if (kind === 'idle') {
    if (every(fx, 'tea', dt, 0.6)) {
      emit(fx, {
        type: 'puff',
        x: hx + 10 * e.face,
        y: hy + 14,
        vx: 2,
        vy: -9,
        life: 1.6,
        size: 1.6,
        color: '#ffffff',
      });
    }
    if (e.asleep && every(fx, 'z', dt, 1.1)) {
      emit(fx, {
        type: 'text',
        text: 'z',
        x: hx + 8,
        y: hy - 14,
        vx: 9,
        vy: -12,
        life: 2.4,
        size: 8 + r() * 4,
        color: '#9fb4ff',
      });
    }
  }
  if (kind === 'compact' && every(fx, 'dust', dt, 0.18)) {
    emit(fx, {
      type: 'puff',
      x: hx + 18 * e.face,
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
      });
    }
  }
  if (kind === 'thinking') {
    const lvl = e.effort ? EFFORT_LEVEL[e.effort] : 2;
    if (every(fx, 'think', dt, 0.55 / lvl)) {
      const ang = r() * TAU;
      const color = e.effort && lvl >= 3 ? EFFORT_COLOR[e.effort] : '#fff3a0';
      emit(fx, {
        type: 'spark',
        x: hx + Math.cos(ang) * (12 + lvl * 3),
        y: hy - 14 + Math.sin(ang) * 5,
        vy: -6 - lvl * 2,
        life: 1 + lvl * 0.15,
        size: 1.4 + lvl * 0.25,
        color,
      });
    }
  }
}
