#!/usr/bin/env node
// Agentovo – a tiny zero-dependency server.
// Receives events from Claude Code hooks (POST /event), keeps the agents' state
// and streams it to the browser via Server-Sent Events (GET /events).
'use strict';
const http = require('http');
const fs = require('fs');
const os = require('os');
const { execFile } = require('child_process');
const path = require('path');

const PORT = +process.env.AGENTOVO_PORT || 47321;
const PUB = path.join(__dirname, 'public');
const sessions = new Map();
const clients = new Set();
let lastOpen = 0;
let lastActivity = Date.now();

const base = (p) => (p ? path.basename(p.replace(/\/+$/, '')) || p : '?');
const short = (s, n = 70) => {
  s = String(s ?? '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
};
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return short(u, 40); } };

function bashKind(cmd) {
  const c = String(cmd || '').toLowerCase();
  if (/\b(pytest|jest|vitest|mocha|go test|cargo test|(npm|pnpm|yarn|bun)( run)? test|unittest|phpunit|rspec|ctest|playwright test)\b/.test(c)) return 'test';
  if (/\bgit push\b|\bgh pr create\b/.test(c)) return 'push';
  if (/(^|&&|;|\|)\s*(git|gh)\s/.test(c)) return 'git';
  if (/\b(npm|pnpm|yarn|bun) (i|install|add|ci)\b|\bpip3? install\b|\buv (add|sync|pip)\b|\bapt(-get)? install\b|\bcargo add\b|\bpoetry (add|install)\b|\bbrew install\b/.test(c)) return 'install';
  if (/\b(vercel|netlify|fly) deploy\b|\bvercel( --prod)?\s*$|\bkubectl (apply|rollout)\b|\bhelm (install|upgrade)\b|\bdocker (push|compose up)\b|\bterraform apply\b|\bdeploy\b|^\s*ssh\b/.test(c)) return 'deploy';
  if (/\b(eslint|prettier|ruff|black|flake8|mypy|basedpyright|pyright|clippy|rustfmt|gofmt|biome|stylelint)\b|\b(npm|pnpm|yarn) (run )?(lint|format)\b/.test(c)) return 'lint';
  if (/\b(build|make|tsc|webpack|cargo build|gcc|g\+\+|cmake|docker build|compile)\b/.test(c)) return 'build';
  if (/\b(psql|sqlite3|mysql|mongosh|redis-cli|prisma|alembic|duckdb)\b|\bmigrat/.test(c)) return 'db';
  if (/^\s*(curl|wget)\b/.test(c)) return 'net';
  if (/^\s*(ls|cat|find|grep|rg|head|tail|tree|wc|pwd|sed -n|less|stat|du|file)\b/.test(c)) return 'look';
  if (/^\s*(python3?|node|deno|bun|uv run|ruby|go run|cargo run|java|\.\/)/.test(c)) return 'script';
  return 'run';
}

const BASH = {
  test: ['🧪', 'Running tests'],
  push: ['🛫', 'Pushing to git'],
  git: ['🌿', 'Working with git'],
  install: ['📦', 'Installing packages'],
  deploy: ['🚀', 'Deploying'],
  lint: ['✨', 'Tidying code (lint/format)'],
  build: ['⚙️', 'Building the project'],
  db: ['🗄️', 'Working with the database'],
  look: ['🗂️', 'Browsing files in the terminal'],
  script: ['▶️', 'Running a script'],
  run: ['💻', 'Typing commands in the terminal'],
};
const IMG = /\.(png|jpe?g|gif|webp|svg|bmp|pdf|ico)$/i;
const DOC = /\.(md|mdx|txt|rst|tex|adoc|org)$/i;

function classifyTool(name, input = {}) {
  const file = base(input.file_path || input.notebook_path || input.path || '');
  switch (name) {
    case 'Edit': case 'MultiEdit': return DOC.test(file) ? ['coding', 'docs', '🪶', 'Writing docs', file] : ['coding', 'edit', '✏️', 'Editing code', file];
    case 'Write': return DOC.test(file) ? ['coding', 'docs', '🪶', 'Writing docs', file] : ['coding', 'write', '📝', 'Writing a new file', file];
    case 'NotebookEdit': return ['coding', 'notebook', '📓', 'Editing a notebook', file];
    case 'Read': return IMG.test(file) ? ['viewing', '', '🖼️', 'Looking at an image / PDF', file] : ['reading', '', '📖', 'Reading a file', file];
    case 'LSP': return ['reading', 'lsp', '🧭', 'Exploring code via LSP', input.operation || file];
    case 'Grep': return ['searching', 'grep', '🔎', 'Searching the code', input.pattern];
    case 'Glob': return ['searching', 'glob', '🔎', 'Looking for files', input.pattern];
    case 'ToolSearch': return ['searching', 'tools', '🧰', 'Looking for the right tool', input.query];
    case 'WebSearch': return ['research', 'search', '🔭', 'Researching the web', input.query];
    case 'WebFetch': return ['research', 'fetch', '🌐', 'Reading a web page', host(input.url)];
    case 'Bash': {
      const k = bashKind(input.command);
      if (k === 'net') return ['research', 'net', '🌐', 'Downloading from the internet', input.description || input.command];
      return ['bash', k, BASH[k][0], BASH[k][1], input.description || input.command];
    }
    case 'BashOutput': case 'Monitor': return ['bash', 'watch', '⏳', 'Watching a background job', input.description || ''];
    case 'KillShell': case 'TaskStop': return ['bash', 'run', '🛑', 'Stopping a process', ''];
    case 'Task': case 'Agent': return ['summon', '', '🐣', 'Sending out a little Claude (subagent)', input.description || input.subagent_type];
    case 'TodoWrite': return ['planning', 'todo', '📋', 'Planning tasks', ''];
    case 'TaskCreate': case 'TaskUpdate': case 'TaskList': case 'TaskGet':
      return ['planning', 'task', '📋', 'Managing the task list', input.subject || input.title || ''];
    case 'EnterPlanMode': return ['planning', 'plan', '📐', 'Drafting a plan', ''];
    case 'ExitPlanMode': return ['asking', 'plan', '📐', 'Showing you the plan for approval', ''];
    case 'AskUserQuestion': return ['asking', 'question', '❓', 'Asking you a question', (input.questions?.[0]?.question) || ''];
    case 'Skill': return ['magic', 'skill', '✨', 'Using a skill', input.skill || input.command];
    case 'SendMessage': return ['magic', 'mail', '🕊️', 'Messaging another agent', input.to || ''];
    case 'EnterWorktree': case 'ExitWorktree': return ['bash', 'git', '🌿', 'Switching worktree', ''];
    default:
      if (name.startsWith('mcp__')) {
        const [, server, tool] = name.split('__');
        return ['magic', 'mcp', '🔮', 'Casting MCP magic: ' + server.replace(/^claude_ai_|^plugin_/, ''), tool];
      }
      return ['bash', 'run', '🛠️', 'Using tool ' + name, ''];
  }
}

// claude-opus-5-5 → { family: 'opus', label: 'Opus 5.5' }; claude-3-5-sonnet-… → Sonnet 3.5
function parseModel(id) {
  const m = String(id).toLowerCase();
  const fam = (m.match(/fable|mythos|opus|sonnet|haiku/) || [])[0];
  if (!fam) return { id, family: '', label: id.replace(/^claude-/, '') };
  const v = m.match(new RegExp(fam + '-(\\d{1,2})(?!\\d)(?:-(\\d{1,2})(?!\\d))?'));
  let ver = v ? v[1] + (v[2] ? '.' + v[2] : '') : '';
  if (!ver) { const o = m.match(/claude-(\d)-(\d)-/); if (o) ver = o[1] + '.' + o[2]; }
  return { id, family: fam, label: fam[0].toUpperCase() + fam.slice(1) + (ver ? ' ' + ver : '') };
}

function newSession(key, ev, now) {
  return {
    key, sessionId: ev.session_id, pid: ev.claude_pid || null, cwd: ev.cwd || '', project: base(ev.cwd),
    startedAt: now, lastAt: now, seq: 0,
    act: 'arrive', sub: '', icon: '👋', text: 'Arriving at the office', detail: '', phase: 'pre',
    todos: [], subagents: 0, helper: '', err: 0, ending: false, endAt: 0,
    counts: { tools: 0, edits: 0, reads: 0, searches: 0, web: 0, bash: 0, agents: 0, prompts: 0 },
    files: 0, history: [], model: null, effort: '', kids: [], done: 0,
    ctx: null, dirty: null, diff: null, commitAt: 0, pushAt: 0,
  };
}
const fileSets = new Map();

// ── Per-project stats, kept across sessions (trophies, how lived-in the room is) ──
const CACHE_DIR = path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'agentovo');
const PROJ_FILE = path.join(CACHE_DIR, 'projects.json');
let projects = {};
try { projects = JSON.parse(fs.readFileSync(PROJ_FILE, 'utf8')) || {}; } catch {}
let projSave = null;
function flushProjects() { if (projSave) { clearTimeout(projSave); projSave = null; } try { fs.mkdirSync(CACHE_DIR, { recursive: true }); fs.writeFileSync(PROJ_FILE, JSON.stringify(projects)); } catch {} }
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { flushProjects(); process.exit(0); });
function saveProjects() {
  if (projSave) return;
  projSave = setTimeout(() => {
    projSave = null;
    try { fs.mkdirSync(CACHE_DIR, { recursive: true }); fs.writeFileSync(PROJ_FILE + '.tmp', JSON.stringify(projects)); fs.renameSync(PROJ_FILE + '.tmp', PROJ_FILE); } catch {}
  }, 15000);
}
const projOf = (s) => (projects[s.cwd || s.key] ||= { activeMs: 0, sessions: 0, tasks: 0, commits: 0, pushes: 0, deploys: 0, tests: 0, lines: 0, since: Date.now() });
const ACTIVE = (a) => a && a !== 'idle' && a !== 'arrive' && a !== 'leave';
const ticks = new Map();                                              // key → [since, act] of the current stretch
function projectTick(s, act, now) {
  const p = projOf(s), k = ticks.get(s.key);
  if (k && ACTIVE(k[1])) p.activeMs += Math.max(0, now - k[0]);
  ticks.set(s.key, [now, act]);
  saveProjects();
}
function projView(s, now) {
  const p = { ...projOf(s) }, k = ticks.get(s.key);
  if (k && ACTIVE(k[1])) p.activeMs += now - k[0];
  return p;
}

// Context window of a model (tokens). Current (5.x / Fable / Mythos) models have 1M, older ones 200K.
function ctxWindow(m) {
  if (+process.env.AGENTOVO_CONTEXT) return +process.env.AGENTOVO_CONTEXT;
  if (!m) return 1e6;
  const v = parseFloat((m.label.match(/\d+(\.\d+)?/) || [])[0]) || 0;
  return m.family === 'fable' || m.family === 'mythos' || v >= 5 ? 1e6 : 2e5;
}

// Uncommitted changes in the project (a pile of papers on the desk)
const gitAt = new Map();
function refreshGit(s, force) {
  const now = Date.now();
  if (!s.cwd || (!force && now - (gitAt.get(s.key) || 0) < 4000)) return;
  gitAt.set(s.key, now);
  execFile('git', ['-C', s.cwd, 'status', '--porcelain', '--untracked-files=normal'], { timeout: 3000, maxBuffer: 4e6 }, (err, out) => {
    const n = err ? null : out.split('\n').filter(Boolean).length;
    if (n !== s.dirty) { s.dirty = n; broadcast(); }
  });
}

// Full activity timeline of each session (kept outside the session object so it isn't streamed raw).
const timelines = new Map(); // key → { segs: [[t, act]], errs: [t] }
function tlOf(s) { let tl = timelines.get(s.key); if (!tl) { tl = { segs: [], errs: [] }; timelines.set(s.key, tl); } return tl; }
function record(s, act, now, toolCall, label = '', sub = '') {
  const tl = tlOf(s);
  // The model writes a tool call before PreToolUse fires, so that time belongs to the new tool's activity.
  // Before a prompt / stop it was thinking or writing the answer.
  if (tl.postAt && tl.segs.length && tl.postAt > tl.segs[tl.segs.length - 1][0]) {
    if (toolCall) now = tl.postAt; else if (act !== 'thinking') { const p = tl.postAt; tl.postAt = 0; record(s, 'thinking', p, false, 'Thinking'); }
  }
  tl.postAt = 0;
  const last = tl.segs[tl.segs.length - 1];
  if (last && last[1] === act && last[2] === label) return;
  if (last && now - last[0] < 400) { last[1] = act; last[2] = label; last[3] = sub; return; } // ignore flickers shorter than 0.4 s
  tl.segs.push([now, act, label, sub]);
  if (tl.segs.length > 20000) tl.segs.splice(0, tl.segs.length - 20000);
}
// Squeeze the ACTIVE time (sleep / waiting for the first task / leaving are cut out) into B slots.
function squeeze(segs, errs, now, B) {
  const runs = []; let total = 0;
  segs.forEach(([a, act, label, sub], i) => {
    const b = i + 1 < segs.length ? segs[i + 1][0] : now;
    if (b > a && act !== 'idle' && act !== 'arrive' && act !== 'leave') { runs.push([a, b, act, total, label || '', sub || '']); total += b - a; }
  });
  const from = segs.length ? segs[0][0] : now;
  if (!total) return { from, span: 0, slots: [], shares: [], errs: [] };
  const w = total / B, slots = Array.from({ length: B }, () => ({})), sum = {};
  for (const [a, b, act, off] of runs) {
    sum[act] = (sum[act] || 0) + (b - a);
    for (let k = Math.floor(off / w); k < B && k * w < off + (b - a); k++) {
      const ov = Math.min(off + (b - a), (k + 1) * w) - Math.max(off, k * w);
      if (ov > 0) slots[k][act] = (slots[k][act] || 0) + ov;
    }
  }
  const pick = (o) => Object.keys(o).sort((x, y) => o[y] - o[x])[0] || '';
  // what was going on in the middle of each slot: [label, act, sub, clock time] – for the hover tip and replay
  const lab = []; let ri = 0;
  for (let k = 0; k < B; k++) {
    const mid = (k + 0.5) * w;
    while (ri < runs.length - 1 && runs[ri][3] + runs[ri][1] - runs[ri][0] <= mid) ri++;
    const [a, , act, off, label, sub] = runs[ri];
    lab.push([label, act, sub, Math.round(a + (mid - off))]);
  }
  const at = (t) => { for (const [a, b, , off] of runs) if (t >= a && t <= b) return off + (t - a); const prev = runs.filter((r) => r[1] <= t).pop(); return prev ? prev[3] + prev[1] - prev[0] : 0; };
  return { from, span: total, slots: slots.map(pick), lab, shares: Object.entries(sum).map(([a, ms]) => [a, Math.round((ms / total) * 1000) / 10]).sort((x, y) => y[1] - x[1]), errs: errs.map((t) => Math.min(B - 1, Math.floor(at(t) / w))) };
}
const BUCKETS = 96;
function summary(s, now) {
  const tl = timelines.get(s.key);
  return tl && tl.segs.length ? squeeze(tl.segs, tl.errs, now, BUCKETS) : null;
}

function setAct(s, act, sub, icon, text, detail, now, toolCall) {
  record(s, act, now, toolCall, detail ? `${text}: ${short(detail, 60)}` : text, sub);
  projectTick(s, act, now);
  Object.assign(s, { act, sub, icon, text, detail: short(detail, 90), phase: 'pre', lastAt: now });
  s.history.unshift({ t: now, icon, text: detail ? `${text}: ${short(detail, 48)}` : text });
  if (s.history.length > 8) s.history.length = 8;
}

function handle(ev) {
  const now = Date.now();
  lastActivity = now;
  const key = ev.claude_pid ? 'pid:' + ev.claude_pid : 'sid:' + ev.session_id;
  let s = sessions.get(key);
  const e = ev.hook_event_name;
  if (!s) {
    if (e === 'SessionEnd') return;
    s = newSession(key, ev, now);
    sessions.set(key, s);
    fileSets.set(key, new Set());
    projOf(s).sessions++; refreshGit(s, true);
  }
  s.seq++;
  if (ev.session_id) s.sessionId = ev.session_id;
  if (ev.cwd) { s.cwd = ev.cwd; s.project = base(ev.cwd); }
  if (ev.model_id && (!s.model || s.model.id !== ev.model_id)) s.model = parseModel(ev.model_id);
  if (ev.effort_level) s.effort = ev.effort_level;
  if (ev.ctx_tokens > 0) s.ctx = { used: ev.ctx_tokens, max: ctxWindow(s.model) };
  if (s.ending && e !== 'SessionEnd') { s.ending = false; s.endAt = 0; }

  // Subagent events belong to a little Claude (kid), not to the main agent.
  if (ev.agent_id && (e === 'PreToolUse' || e === 'PostToolUse' || e === 'PostToolUseFailure')) {
    let kid = s.kids.find((k) => k.id === ev.agent_id);
    if (!kid) { kid = { id: ev.agent_id, type: ev.agent_type || '', act: '', sub: '', icon: '🐣', text: 'Getting to work', detail: '', bornAt: now }; s.kids.push(kid); }
    kid.lastAt = now;
    if (e === 'PreToolUse') {
      const [act, sub, icon, text, detail] = classifyTool(ev.tool_name || '', ev.tool_input || {});
      Object.assign(kid, { act, sub, icon, text, detail: short(detail, 40) });
      s.helper = `${icon} ${text}${detail ? ': ' + short(detail, 30) : ''}`;
      s.counts.tools++;
    }
    return;
  }

  switch (e) {
    case 'SessionStart':
      if (ev.source === 'compact') break;
      setAct(s, 'arrive', ev.source || '', '👋',
        ev.source === 'resume' ? 'Back to unfinished work' : ev.source === 'clear' ? 'Starting with a clean desk' : 'Arriving at the office', '', now);
      break;
    case 'UserPromptSubmit':
      s.counts.prompts++;
      setAct(s, 'thinking', 'prompt', '💌', 'Got a task from you', ev.prompt, now);
      break;
    case 'PreToolUse': {
      const name = ev.tool_name || '';
      const input = ev.tool_input || {};
      const [act, sub, icon, text, detail] = classifyTool(name, input);
      setAct(s, act, sub, icon, text, detail, now, true);
      s.counts.tools++;
      const c = s.counts;
      if (act === 'coding') c.edits++;
      else if (act === 'reading') c.reads++;
      else if (act === 'searching') c.searches++;
      else if (act === 'research') c.web++;
      else if (act === 'bash') c.bash++;
      if (act === 'summon') { c.agents++; s.subagents++; }
      const pr = projOf(s);
      if (ev.diff && act === 'coding') { s.diff = { file: base(input.file_path || input.notebook_path || ''), add: ev.diff.add | 0, del: ev.diff.del | 0, at: now }; pr.lines += ev.diff.add | 0; }
      if (act === 'bash' && sub === 'git' && /\bcommit\b/.test(input.command || '')) { s.commitAt = now; pr.commits++; }
      if (act === 'bash' && sub === 'push') { s.pushAt = now; pr.pushes++; }
      if (act === 'bash' && sub === 'deploy') pr.deploys++;
      if (act === 'bash' && sub === 'test') pr.tests++;
      if (name === 'TodoWrite' && Array.isArray(input.todos)) {
        s.todos = input.todos.slice(0, 7).map((t) => ({ text: short(t.content || t.activeForm, 40), status: t.status }));
      }
      const fp = input.file_path || input.notebook_path;
      if (fp && (act === 'coding' || act === 'reading')) {
        const set = fileSets.get(key);
        if (set.size < 5000) set.add(fp);
        s.files = set.size;
      }
      break;
    }
    case 'PostToolUse':
    case 'PostToolUseFailure': {
      s.phase = 'post';
      tlOf(s).postAt = now;
      refreshGit(s);
      s.lastAt = now;
      if (ev.tool_name === 'Task' || ev.tool_name === 'Agent') {
        s.subagents = Math.max(0, s.subagents - 1);
        // a subagent finished: the least recently active kid leaves
        if (s.kids.length > s.subagents) { s.kids.sort((a, b) => (a.lastAt || 0) - (b.lastAt || 0)); s.kids.shift(); }
        if (!s.subagents && !s.kids.length) s.helper = '';
      }
      const r = ev.tool_response;
      if (e === 'PostToolUseFailure' || (r && typeof r === 'object' && (r.is_error === true || r.interrupted === true))) { s.err = now; const tl = tlOf(s); tl.errs.push(now); if (tl.errs.length > 500) tl.errs.shift(); }
      break;
    }
    case 'Notification': {
      const msg = String(ev.message || '');
      const type = ev.notification_type || '';
      if (type === 'permission_prompt' || /permission/i.test(msg)) setAct(s, 'asking', 'permission', '🔔', 'Asking for your permission', msg, now);
      else if (type === 'idle_prompt' || /waiting for your input/i.test(msg)) { if (s.act !== 'idle') setAct(s, 'idle', 'waiting', '💤', 'Sleeping, waiting for you', '', now); }
      else setAct(s, 'asking', 'notify', '🔔', 'Calling you', msg, now);
      break;
    }
    case 'Stop':
      s.subagents = 0; s.helper = '';
      s.kids = s.kids.filter((k) => now - (k.lastAt || k.bornAt) < 15000); // background subagents may still be running
      if (s.act !== 'idle') { s.done++; projOf(s).tasks++; }           // finished tasks make the plant grow
      refreshGit(s, true);
      setAct(s, 'idle', 'done', '💤', 'Done – going to sleep', '', now);
      break;
    case 'SubagentStop': {
      const i = ev.agent_id ? s.kids.findIndex((k) => k.id === ev.agent_id) : -1;
      if (i >= 0) s.kids.splice(i, 1);
      break;
    }
    case 'PreCompact':
      setAct(s, 'compact', ev.trigger || '', '🧹', 'Tidying up memory (compacting)', '', now);
      break;
    case 'SessionEnd':
      if (ev.reason === 'clear') break; // the same terminal continues with a new session
      s.ending = true; s.endAt = now;
      setAct(s, 'leave', '', '🌙', 'Heading home', '', now);
      break;
  }
}

// Client build id: when files in public/ change, open windows reload themselves.
function buildId() {
  try { return fs.readdirSync(PUB).map((f) => fs.statSync(path.join(PUB, f)).mtimeMs).join('-'); } catch { return ''; }
}
function snapshot() {
  const now = Date.now();
  return JSON.stringify({ now, build: buildId(), sessions: [...sessions.values()].map((s) => ({ ...s, tl: summary(s, now), proj: projView(s, now) })) });
}
let pending = null;
function broadcast() {
  if (pending) return;
  pending = setTimeout(() => {
    pending = null;
    const data = `data: ${snapshot()}\n\n`;
    for (const res of clients) res.write(data);
  }, 60);
}

// Cleanup: closed terminals, dead processes, long-silent sessions without a PID.
setInterval(() => {
  const now = Date.now();
  let changed = false;
  for (const [k, s] of sessions) {
    const nk = s.kids.length;
    s.kids = s.kids.filter((kd) => now - (kd.lastAt || kd.bornAt) < 120000);
    if (s.kids.length !== nk) changed = true;
    if (!s.ending && s.pid) {
      try { process.kill(s.pid, 0); } catch (err) {
        if (err.code === 'ESRCH') {
          s.ending = true; s.endAt = now; setAct(s, 'leave', '', '🌙', 'Heading home', '', now); changed = true;
        }
      }
    }
    if (!s.ending && !s.pid && now - s.lastAt > 3 * 3600e3) { s.ending = true; s.endAt = now; changed = true; }
    if (s.ending && now - s.endAt > 7000) { projectTick(s, 'leave', now); sessions.delete(k); fileSets.delete(k); timelines.delete(k); ticks.delete(k); gitAt.delete(k); changed = true; }
  }
  if (changed) broadcast();
  for (const res of clients) res.write(': ping\n\n');
  // The server exits on its own after an hour with no agents and no viewers.
  if (!sessions.size && !clients.size && now - lastActivity > 3600e3) { flushProjects(); process.exit(0); }
}, 4000);

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'POST' && url.pathname === '/event') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 2e6) req.destroy(); });
    req.on('end', () => {
      try { handle(JSON.parse(body)); broadcast(); res.end('ok'); }
      catch (err) { res.statusCode = 400; res.end(String(err)); }
    });
    return;
  }
  if (url.pathname === '/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.write(`retry: 2000\ndata: ${snapshot()}\n\n`);
    clients.add(res);
    lastActivity = Date.now();
    req.on('close', () => clients.delete(res));
    return;
  }
  if (url.pathname === '/should-open') {
    const now = Date.now();
    const open = clients.size === 0 && now - lastOpen > 30000;
    if (open) lastOpen = now;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ open }));
    return;
  }
  if (url.pathname === '/state') { res.setHeader('Content-Type', 'application/json'); res.end(snapshot()); return; }
  if (url.pathname === '/health') { res.end(JSON.stringify({ app: 'agentovo', sessions: sessions.size, clients: clients.size })); return; }

  const rel = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  const file = path.normalize(path.join(PUB, rel));
  if (!file.startsWith(PUB + path.sep)) { res.statusCode = 403; res.end(); return; }
  fs.readFile(file, (err, buf) => {
    if (err) { res.statusCode = 404; res.end('404'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(buf);
  });
});
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') process.exit(0); // another instance is already running
  throw err;
});
server.listen(PORT, '127.0.0.1', () => console.log(`Agentovo running at http://127.0.0.1:${PORT}`));
