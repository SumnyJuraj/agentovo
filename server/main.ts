import http from 'node:http';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import { type HookEvent, parseHookEvent } from '../shared/hook.ts';
import { parseAgyHook, parseCodexHook } from '../shared/vendor-hooks.ts';
import type { Agent } from '../shared/village.ts';
import { codexSession } from './codex-session.ts';
import { openBrowser } from './open-browser.ts';
import { ensurePlugins } from './plugin.ts';
import { gitProject } from './project.ts';
import { watchRegistry } from './registry.ts';
import { lastAnswer, type TranscriptReader, transcriptPath, transcriptReader } from './transcript.ts';
import {
  applyAnswer,
  applyCodexSession,
  applyEvent,
  applyRegistry,
  createVillage,
  endProcess,
  snapshot,
  tick,
} from './village.ts';

const villagePort = 47321;
const maxBodyBytes = 50 * 1024 * 1024;
const broadcastDelay = 60;
const tickInterval = 1000;
const pingInterval = 15_000;
const browserDelay = 2000;
// A restarted server sees its open tabs back well within `browserDelay`.
const reconnectDelay = 500;

// Hook payloads carry file contents, prompts and tool output; the village reads only these fields.
const eventFields = new Set([
  'session_id',
  'hook_event_name',
  'cwd',
  'transcript_path',
  'agent_id',
  'agent_type',
  'effort',
  'tool_name',
  'tool_use_id',
  'source',
  'reason',
  'model',
  'session_title',
  'to_model',
  'notification_type',
]);
const toolInputFields = new Set([
  'file_path',
  'filePath',
  'notebook_path',
  'path',
  'pattern',
  'query',
  'url',
  'command',
  'description',
  'subagent_type',
  'skill',
  'to',
  'subject',
  'operation',
]);
const todoFields = new Set(['content', 'activeForm', 'status']);
const maxTextLength = 500;

function pickText(value: object, fields: Set<string>): Record<string, unknown> {
  const picked: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(value)) {
    if (fields.has(key) && typeof field === 'string') picked[key] = field.slice(0, maxTextLength);
  }
  return picked;
}

function trimToolInput(input: object): Record<string, unknown> {
  const trimmed = pickText(input, toolInputFields);
  if ('todos' in input && Array.isArray(input.todos)) {
    trimmed.todos = input.todos.map((todo) =>
      typeof todo === 'object' && todo !== null ? pickText(todo, todoFields) : todo,
    );
  }
  return trimmed;
}

// A failed tool response shows as flags such as `is_error`; its content stays out.
function responseFlags(response: unknown): unknown {
  if (typeof response !== 'object' || response === null) return undefined;
  return Object.fromEntries(Object.entries(response).filter(([, value]) => typeof value === 'boolean'));
}

function trimPayload(json: unknown): unknown {
  if (typeof json !== 'object' || json === null) return json;
  const trimmed: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(json)) {
    if (eventFields.has(key)) trimmed[key] = value;
    else if (key === 'tool_input') {
      trimmed[key] = typeof value === 'object' && value !== null ? trimToolInput(value) : value;
    } else if (key === 'tool_response') trimmed[key] = responseFlags(value);
  }
  return trimmed;
}

async function readBody(req: http.IncomingMessage): Promise<string | undefined> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= maxBodyBytes) chunks.push(chunk);
  }
  return size > maxBodyBytes ? undefined : Buffer.concat(chunks).toString('utf8');
}

function finish(res: http.ServerResponse, status: number): void {
  res.writeHead(status).end();
}

export type VillageServer = { url: string; hadClient(): boolean; close(): Promise<void> };

export async function startServer({ port }: { port: number }): Promise<VillageServer> {
  const state = createVillage(gitProject);
  const clients = new Set<http.ServerResponse>();
  let hadClient = false;
  let sentOffices = '';
  let broadcastTimer: NodeJS.Timeout | undefined;
  let allowedHosts = new Set<string>();
  // A reader per session id. A session without hooks gets the path Claude Code uses for its folder.
  const transcripts = new Map<string, { file: string; reader: TranscriptReader }>();

  function broadcastSoon(): void {
    if (broadcastTimer || clients.size === 0) return;
    broadcastTimer = setTimeout(() => {
      broadcastTimer = undefined;
      const village = snapshot(state, Date.now());
      sentOffices = JSON.stringify(village.offices);
      const data = `data: ${JSON.stringify(village)}\n\n`;
      for (const client of clients) client.write(data);
    }, broadcastDelay);
  }

  // Model and effort come from the transcript's last answer; hooks carry them only on some events.
  async function readTranscript(sessionId: string, file: string): Promise<void> {
    let transcript = transcripts.get(sessionId);
    if (transcript?.file !== file) {
      transcript = { file, reader: transcriptReader(file) };
      transcripts.set(sessionId, transcript);
    }
    const answer = lastAnswer(await transcript.reader.read());
    if (answer) applyAnswer(state, sessionId, answer);
  }

  async function receiveHook(req: http.IncomingMessage, res: http.ServerResponse, agent: Agent): Promise<void> {
    const mediaType = req.headers['content-type']?.split(';')[0]?.trim().toLowerCase();
    if (mediaType !== 'application/json') return finish(res, 415);
    const body = await readBody(req);
    if (body === undefined) return finish(res, 413);
    let event: HookEvent;
    try {
      const json: unknown = JSON.parse(body);
      if (agent === 'claude') {
        event = parseHookEvent(trimPayload(json));
      } else {
        event = agent === 'codex' ? parseCodexHook(json) : parseAgyHook(json);
        if (event.tool_input) event.tool_input = trimToolInput(event.tool_input);
        event.tool_response = responseFlags(event.tool_response);
      }
    } catch {
      return finish(res, 400);
    }
    const info = agent === 'claude' ? registry.lookup(event.session_id) : undefined;
    applyEvent(state, event, Date.now(), info, agent);
    if (agent === 'claude' && event.transcript_path) await readTranscript(event.session_id, event.transcript_path);
    if (agent === 'codex' && ['SessionStart', 'UserPromptSubmit', 'Stop'].includes(event.hook_event_name)) {
      const { title, desktop } = await codexSession(event.session_id, event.transcript_path);
      applyCodexSession(state, event.session_id, title, desktop);
    }
    broadcastSoon();
    finish(res, 204);
  }

  function openStream(req: http.IncomingMessage, res: http.ServerResponse): void {
    hadClient = true;
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
    res.write(`retry: ${reconnectDelay}\n\ndata: ${JSON.stringify(snapshot(state, Date.now()))}\n\n`);
    clients.add(res);
    req.on('close', () => clients.delete(res));
  }

  async function handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    // Blocks DNS rebinding: a web page on another name cannot reach the server through the browser.
    if (!allowedHosts.has(req.headers.host ?? '')) return finish(res, 403);
    const [pathname, query] = (req.url ?? '').split('?');
    if (req.method === 'POST' && pathname === '/hook') {
      const agent = new URLSearchParams(query).get('agent') ?? 'claude';
      if (agent !== 'claude' && agent !== 'codex' && agent !== 'agy') return finish(res, 400);
      return receiveHook(req, res, agent);
    }
    if (req.method === 'GET' && pathname === '/events') return openStream(req, res);
    if (req.method === 'GET' && pathname === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ app: 'agentovo' }));
      return;
    }
    vite.middlewares(req, res);
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((error: unknown) => {
      console.error(error);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });
  const vite = await createViteServer({
    server: { middlewareMode: true, hmr: { server } },
    appType: 'spa',
    logLevel: 'warn',
    clearScreen: false,
  });
  const registry = watchRegistry(
    (sessions) => {
      applyRegistry(state, sessions, Date.now());
      broadcastSoon();
      // A session's registry status changes when it starts or ends a turn, which is when a new answer can appear.
      const reads = [...sessions].map(([sessionId, session]) =>
        readTranscript(sessionId, transcripts.get(sessionId)?.file ?? transcriptPath(session.cwd, sessionId)),
      );
      Promise.all(reads).then(broadcastSoon, console.error);
    },
    (pid) => {
      endProcess(state, pid, Date.now());
      broadcastSoon();
    },
  );
  const ticker = setInterval(() => {
    const now = Date.now();
    tick(state, now);
    const sessionIds = new Set(
      [...state.offices.values()].flatMap((office) => (office.agent === 'claude' ? [...office.sessionIds] : [])),
    );
    for (const sessionId of transcripts.keys()) if (!sessionIds.has(sessionId)) transcripts.delete(sessionId);
    if (clients.size > 0 && JSON.stringify(snapshot(state, now).offices) !== sentOffices) broadcastSoon();
  }, tickInterval);
  const pinger = setInterval(() => {
    for (const client of clients) client.write(': ping\n\n');
  }, pingInterval);

  async function close(): Promise<void> {
    clearInterval(ticker);
    clearInterval(pinger);
    clearTimeout(broadcastTimer);
    registry.close();
    for (const client of clients) client.end();
    await vite.close();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }

  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', () => {
        server.off('error', reject);
        resolve();
      });
    });
  } catch (error) {
    await close();
    throw error;
  }
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('TCP address unavailable');
  const actualPort = address.port;
  allowedHosts = new Set([`127.0.0.1:${actualPort}`, `localhost:${actualPort}`]);
  return { url: `http://127.0.0.1:${actualPort}`, hadClient: () => hadClient, close };
}

async function isVillage(url: string): Promise<boolean> {
  try {
    const response = await fetch(`${url}/health`);
    return z.object({ app: z.literal('agentovo') }).safeParse(await response.json()).success;
  } catch {
    return false;
  }
}

if (import.meta.main) {
  await ensurePlugins();
  try {
    const village = await startServer({ port: villagePort });
    console.log(village.url);
    setTimeout(() => {
      if (!village.hadClient()) openBrowser(village.url);
    }, browserDelay);
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'EADDRINUSE')) throw error;
    const url = `http://127.0.0.1:${villagePort}`;
    if (await isVillage(url)) {
      console.log(url);
      process.exit(0);
    }
    console.error(`Port ${villagePort} is used by another program.`);
    process.exit(1);
  }
}
