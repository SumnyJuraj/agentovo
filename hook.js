#!/usr/bin/env node
// Agentovo hook for Claude Code. Sends the event to the server and, when an agent
// starts, launches the server and the village window. It never prints anything and
// always exits 0, so it can never slow down or affect the agent.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const PORT = +process.env.AGENTOVO_PORT || 47321;
const URL_APP = `http://127.0.0.1:${PORT}/`;
const done = () => process.exit(0);
setTimeout(done, 4000).unref();

// The `claude` process above us = one terminal = one office.
function claudePid() {
  try {
    let pid = process.ppid;
    for (let i = 0; i < 8 && pid > 1; i++) {
      const comm = fs.readFileSync(`/proc/${pid}/comm`, 'utf8').trim();
      const cmd = fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0');
      if (comm === 'claude' || cmd.some((a) => /(^|\/)claude(\.js|\.exe)?$|claude-code/.test(a))) return pid;
      const st = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
      pid = +st.slice(st.lastIndexOf(')') + 2).split(' ')[1];
    }
  } catch {}
  return null;
}

// Current model and reasoning effort: the latest request in the transcript
// (catches /model and /effort switches too), otherwise env and settings.
const EFFORT_RE = /"(?:perTurnEffort|effort)":"(low|medium|high|xhigh|max)"/g;
const USAGE_RE = /"usage":\{([^{}]*)/g;
function detectRuntime(ev) {
  let model = '', effort = '', ctx = 0;
  if (ev.transcript_path) {
    try {
      const fd = fs.openSync(ev.transcript_path, 'r');
      const size = fs.fstatSync(fd).size;
      for (const len of [65536, 1048576]) {
        const n = Math.min(len, size), buf = Buffer.alloc(n);
        fs.readSync(fd, buf, 0, n, size - n);
        const text = buf.toString('utf8');
        const ms = text.match(/"model":"(claude-[^"]+)"/g);
        if (ms && !model) model = ms[ms.length - 1].slice(9, -1);
        const es = [...text.matchAll(EFFORT_RE)];
        if (es.length && !effort) effort = es[es.length - 1][1];
        // context in use = everything the last request sent (fresh + cached input) plus what it wrote
        const us = [...text.matchAll(USAGE_RE)];
        if (us.length && !ctx) {
          const u = us[us.length - 1][1], num = (k) => +((u.match(new RegExp('"' + k + '":(\\d+)')) || [])[1] || 0);
          ctx = num('input_tokens') + num('cache_creation_input_tokens') + num('cache_read_input_tokens') + num('output_tokens');
        }
        if ((model && effort && ctx) || n === size) break;
      }
      fs.closeSync(fd);
    } catch {}
  }
  if (!model && ev.model) model = typeof ev.model === 'string' ? ev.model : ev.model.id || '';
  if (!effort && /^(low|medium|high|xhigh|max)$/.test(process.env.CLAUDE_EFFORT || '')) effort = process.env.CLAUDE_EFFORT;
  if (!effort) {
    try {
      const st = JSON.parse(fs.readFileSync(path.join(require('os').homedir(), '.claude', 'settings.json'), 'utf8'));
      effort = (model && st.modelSettings && st.modelSettings[model] && st.modelSettings[model].effortLevel) || st.effortLevel || '';
    } catch {}
  }
  return { model, effort, ctx };
}

function request(method, p, body, timeout = 600) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, path: p, method, timeout,
      headers: body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } : {} }, (res) => {
      let d = '';
      res.on('data', (c) => (d += c));
      res.on('end', () => resolve(d));
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

function startServer() {
  const logDir = path.join(process.env.XDG_CACHE_HOME || path.join(require('os').homedir(), '.cache'), 'agentovo');
  fs.mkdirSync(logDir, { recursive: true });
  const log = fs.openSync(path.join(logDir, 'server.log'), 'a');
  spawn(process.execPath, [path.join(__dirname, 'server.js')], { detached: true, stdio: ['ignore', log, log] }).unref();
}

function openWindow() {
  if (process.env.AGENTOVO_NO_OPEN) return;
  const cmd = process.platform === 'darwin' ? 'open' : 'xdg-open';
  try { spawn(cmd, [URL_APP], { detached: true, stdio: 'ignore' }).unref(); } catch {}
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  let raw = '';
  for await (const c of process.stdin) raw += c;
  let ev;
  try { ev = JSON.parse(raw); } catch { return; }
  ev.claude_pid = claudePid();
  const rt = detectRuntime(ev);
  ev.model_id = rt.model;
  ev.effort_level = rt.effort;
  if (rt.ctx && !ev.agent_id) ev.ctx_tokens = rt.ctx;
  // Size of an edit (+added −removed lines) – computed here because the contents aren't sent
  const lines = (x) => (typeof x === 'string' && x ? x.split('\n').length : 0);
  const ti = ev.tool_input;
  if (ti && ev.hook_event_name === 'PreToolUse') {
    if (ev.tool_name === 'Write') ev.diff = { add: lines(ti.content), del: 0 };
    else if (ev.tool_name === 'Edit') ev.diff = { add: lines(ti.new_string), del: lines(ti.old_string) };
    else if (ev.tool_name === 'MultiEdit' && Array.isArray(ti.edits)) ev.diff = ti.edits.reduce((d, x) => ({ add: d.add + lines(x.new_string), del: d.del + lines(x.old_string) }), { add: 0, del: 0 });
  }
  delete ev.transcript_path;
  // File contents and outputs aren't needed – send only what gets drawn.
  const r = ev.tool_response;
  if (r !== undefined) ev.tool_response = r && typeof r === 'object' ? { is_error: r.is_error, interrupted: r.interrupted } : {};
  if (ev.tool_input) for (const k of ['content', 'new_string', 'old_string', 'edits', 'new_source']) delete ev.tool_input[k];
  if (typeof ev.prompt === 'string') ev.prompt = ev.prompt.slice(0, 300);
  const body = JSON.stringify(ev);
  const isStart = ev.hook_event_name === 'SessionStart';

  try {
    await request('POST', '/event', body);
  } catch {
    if (!isStart && ev.hook_event_name !== 'UserPromptSubmit') return; // only start the server on session start / a new prompt
    startServer();
    for (let i = 0; i < 20; i++) {
      await sleep(100);
      try { await request('POST', '/event', body); break; } catch {}
    }
  }
  if (isStart) {
    try { if (JSON.parse(await request('GET', '/should-open')).open) openWindow(); } catch {}
  }
}

main().catch(() => {}).finally(done);
