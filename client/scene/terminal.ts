import type { VisualAct } from '../rooms.ts';
import { type Ctx, MONO, ptext } from './iso.ts';

const GREEN = '#7dffa8';
const DIM = 'rgba(125,255,168,.45)';
const SPINNER = '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏';
const TEST_NAMES = ['cart', 'api', 'auth', 'utils', 'db'];
const GIT_GRAPH = ['* main', '|\\', '| * feat', '|/'];
const PUSH_LOG = ['* main', '|  ↑ origin', '|  push ok ✓'];
const LOADING = { install: 'fetching…', build: 'compiling…', deploy: 'uploading…' };

// A terminal on the computer screen (u 2-22, v 42-70, v up): the command and a sketch of its output.
type Terminal = Extract<VisualAct, { kind: 'terminal' }>;
type Screen = { g: Ctx; t: number; detail: string; age: number; failed: boolean };

export function terminalScreen({ g, t, detail, age, failed }: Screen, variant: Terminal['variant']): void {
  g.fillStyle = '#0a140f';
  g.fillRect(2, 42, 20.5, 28);
  g.save();
  g.beginPath();
  g.rect(2, 42, 20.5, 28);
  g.clip();
  const font = `500 3.3px ${MONO}`;
  const line = (i: number, text: string, color = DIM) => ptext(g, text, 3.2, 61 - i * 4.3, font, color);
  ptext(g, `$ ${detail.slice(0, 13)}`, 3.2, 66, font, GREEN);
  const shown = (rate: number, count: number) => Math.min(count, Math.floor(age * rate));
  switch (variant) {
    case 'test':
      for (const [i, name] of TEST_NAMES.slice(0, shown(2.2, 5)).entries()) {
        const bad = failed && i === shown(2.2, 5) - 1;
        line(i, `${bad ? '✗' : '✓'} ${name}`, bad ? '#ff6b7a' : GREEN);
      }
      break;
    case 'git':
    case 'push': {
      const log = variant === 'push' ? PUSH_LOG : GIT_GRAPH;
      for (const [i, text] of log.slice(0, shown(2.5, log.length)).entries()) line(i, text, i ? DIM : GREEN);
      break;
    }
    case 'install':
    case 'build':
    case 'deploy': {
      const k = Math.min(1, (age * 0.35) % 1.15);
      line(0, LOADING[variant]);
      g.strokeStyle = GREEN;
      g.lineWidth = 0.5;
      g.strokeRect(3.2, 50, 17, 3);
      g.fillStyle = GREEN;
      g.fillRect(3.6, 50.4, 16.2 * k, 2.2);
      ptext(g, `${Math.round(k * 100)}%`, 3.2, 45.5, font, GREEN);
      break;
    }
    case 'db':
      g.strokeStyle = DIM;
      g.lineWidth = 0.4;
      g.beginPath();
      for (let i = 0; i < 4; i++) {
        g.moveTo(3, 61 - i * 4);
        g.lineTo(21, 61 - i * 4);
      }
      for (const u of [3, 9, 15, 21]) {
        g.moveTo(u, 61);
        g.lineTo(u, 49);
      }
      g.stroke();
      line(3, '(3 rows)', GREEN);
      break;
    case 'lint':
      line(0, 'checking…');
      if (age > 1) line(1, '0 problems', GREEN);
      break;
    case 'watch':
      line(0, `${SPINNER[Math.floor(t * 10) % SPINNER.length]} running…`, GREEN);
      line(1, `elapsed ${Math.floor(age)}s`);
      break;
    case 'stop':
      line(0, '^C', GREEN);
      break;
    default: {
      const off = (t * 9) % 4.3;
      g.fillStyle = DIM;
      for (let i = 0; i < 5; i++) g.fillRect(3.2, 58 - i * 4.3 + off - 4.3, 4 + ((i * 7) % 13), 1.5);
    }
  }
  if (Math.floor(t * 2.5) % 2) {
    g.fillStyle = GREEN;
    g.fillRect(19.4, 43.5, 1.8, 2.6);
  }
  g.restore();
}
