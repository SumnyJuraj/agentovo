import type { Office } from '../shared/village.ts';
import { clamp } from './scene/math.ts';

const LOOPS = ['day', 'night', 'typing'] as const;
const CUES = ['waiting', 'done', 'arrive', 'leave'] as const;
type Loop = (typeof LOOPS)[number];
type Cue = (typeof CUES)[number];
type Name = Loop | Cue;

// Files in `client/public/sounds`, made once with the ElevenLabs sound effects API.
const FILES: Record<Name, string> = {
  day: 'ambient-day',
  night: 'ambient-night',
  typing: 'typing',
  waiting: 'chime-waiting',
  done: 'done',
  arrive: 'helper-arrive',
  leave: 'helper-leave',
};

// Loudness of each sound against the master volume, which keeps the whole village quiet.
const MASTER = 0.4;
const LEVEL: Record<Name, number> = {
  day: 0.5,
  night: 0.5,
  typing: 0.25,
  waiting: 0.7,
  done: 0.45,
  arrive: 0.35,
  leave: 0.3,
};
// The same cue plays at most once in this many ms, so a crowd of helpers makes one whoosh.
const CUE_GAP_MS = 1200;
// Loops follow their target loudness with this time constant, in seconds.
const FADE = 0.6;
// MP3 encoder priming and padding trimmed from each end, and equal-power cross-fade length, in seconds.
const LOOP_PAD_S = 0.08;
const LOOP_FADE_S = 2;

export function crossfadeLoop(src: Float32Array, sampleRate: number): Float32Array {
  const pad = Math.min(Math.floor(sampleRate * LOOP_PAD_S), Math.floor(src.length * 0.05));
  const usable = src.length - pad * 2;
  const fade = Math.min(Math.floor(sampleRate * LOOP_FADE_S), Math.floor(usable / 4));
  const length = usable - fade;
  if (length <= 0 || fade <= 0) return src.slice();
  const out = new Float32Array(length);
  for (let i = 0; i < fade; i++) {
    const t = (i / fade) * Math.PI * 0.5;
    out[i] = (src[pad + i] ?? 0) * Math.sin(t) + (src[pad + length + i] ?? 0) * Math.cos(t);
  }
  out.set(src.subarray(pad + fade, pad + length), fade);
  return out;
}

function seamlessLoop(ctx: AudioContext, raw: AudioBuffer): AudioBuffer {
  const first = crossfadeLoop(raw.getChannelData(0), raw.sampleRate);
  const out = ctx.createBuffer(raw.numberOfChannels, first.length, raw.sampleRate);
  out.getChannelData(0).set(first);
  for (let ch = 1; ch < raw.numberOfChannels; ch++)
    out.getChannelData(ch).set(crossfadeLoop(raw.getChannelData(ch), raw.sampleRate));
  return out;
}

// Who types at a computer: code, docs and every command except watching a job and stopping one.
const typing = (a: Office['activity']): boolean =>
  a.kind === 'coding' || (a.kind === 'terminal' && a.variant !== 'watch' && a.variant !== 'stop');

// What the sounds react to in one snapshot.
type Seen = { offices: Office[]; typing: boolean; waiting: Set<string>; done: Set<string>; helpers: Set<string> };

function see(offices: Office[]): Seen {
  const live = offices.filter((o) => !o.leaving);
  return {
    offices,
    typing: live.some((o) => typing(o.activity) || o.helpers.some((h) => typing(h.activity))),
    waiting: new Set(live.filter((o) => o.activity.kind === 'asking').map((o) => `${o.key}:${o.activity.since}`)),
    done: new Set(
      live
        .filter((o) => o.activity.kind === 'idle' && o.activity.variant === 'done')
        .map((o) => `${o.key}:${o.activity.since}`),
    ),
    helpers: new Set(live.flatMap((o) => o.helpers.map((h) => `${o.key}:${h.id}`))),
  };
}

const added = (now: Set<string>, before: Set<string>): boolean => [...now].some((k) => !before.has(k));

export type Sound = { update(offices: Office[], night: number, on: boolean): void };

// The village's sounds through Web Audio: ambient loops for day and night that cross-fade with the sky, soft typing
// while anyone types, and short cues when an agent starts to wait, finishes a turn, or a helper comes or goes.
// Audio starts only after a click or key press, and pauses while the tab is hidden.
export function createSound(): Sound {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  const buffers = new Map<Cue, AudioBuffer>();
  const loops = new Map<Loop, GainNode>();
  const lastCue = new Map<Cue, number>();
  let seen: Seen | null = null;
  let wanted = false;

  function start(): void {
    if (ctx) {
      if (ctx.state === 'suspended' && !document.hidden) void ctx.resume();
      return;
    }
    const c = new AudioContext();
    ctx = c;
    master = c.createGain();
    master.gain.value = MASTER;
    master.connect(c.destination);
    const load = (name: Name) =>
      fetch(`/sounds/${FILES[name]}.mp3`)
        .then((r) => r.arrayBuffer())
        .then((data) => c.decodeAudioData(data));
    for (const name of LOOPS) void load(name).then((buffer) => loop(name, buffer));
    for (const name of CUES) void load(name).then((buffer) => buffers.set(name, buffer));
  }

  function loop(name: Loop, buffer: AudioBuffer): void {
    if (!ctx || !master) return;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(master);
    const source = ctx.createBufferSource();
    source.buffer = seamlessLoop(ctx, buffer);
    source.loop = true;
    source.connect(gain);
    source.start();
    loops.set(name, gain);
  }

  function cue(name: Cue): void {
    const buffer = buffers.get(name);
    if (!ctx || !master || !buffer || ctx.state !== 'running') return;
    const now = performance.now();
    if (now - (lastCue.get(name) ?? 0) < CUE_GAP_MS) return;
    lastCue.set(name, now);
    const gain = ctx.createGain();
    gain.gain.value = LEVEL[name];
    gain.connect(master);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(gain);
    source.start();
  }

  // Browsers let audio start only from a person's gesture.
  const unlock = () => {
    if (wanted) start();
  };
  addEventListener('pointerdown', unlock);
  addEventListener('keydown', unlock);
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) void ctx.suspend();
    else if (wanted) void ctx.resume();
  });

  return {
    update(offices, night, on) {
      if (on !== wanted) {
        wanted = on;
        if (on && navigator.userActivation.hasBeenActive) start();
        if (!on && ctx) void ctx.suspend();
      }
      const before = seen;
      const now = before?.offices === offices ? before : see(offices);
      seen = now;
      if (!on || !ctx) return;
      const targets: [Loop, number][] = [
        ['day', 1 - clamp(night, 0, 1)],
        ['night', clamp(night, 0, 1)],
        ['typing', now.typing ? 1 : 0],
      ];
      for (const [name, level] of targets)
        loops.get(name)?.gain.setTargetAtTime(level * LEVEL[name], ctx.currentTime, FADE);
      if (!before || now === before) return;
      if (added(now.waiting, before.waiting)) cue('waiting');
      if (added(now.done, before.done)) cue('done');
      if (added(now.helpers, before.helpers)) cue('arrive');
      if (added(before.helpers, now.helpers)) cue('leave');
    },
  };
}
