import http from 'node:http';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import { type HookEvent, parseHookEvent } from '../shared/hook.ts';
import { parseAgyHook, parseCodexHook } from '../shared/vendor-hooks.ts';
import type { Agent } from '../shared/village.ts';
import { codexSession } from './codex-session.ts';
import { hasErrorCode } from './errors.ts';
import { createEvents } from './events.ts';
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
const tickInterval = 1000;
const browserDelay = 2000;

async function readBody(req: http.IncomingMessage): Promise<string | undefined> {
  const chunks: Buffer[] = [];
  let size = 0;
  const stream: AsyncIterable<unknown> = req.iterator({ destroyOnReturn: false });
  for await (const chunk of stream) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    size += buffer.length;
    if (size > maxBodyBytes) return undefined;
    chunks.push(buffer);
  }
  return Buffer.concat(chunks, size).toString('utf8');
}

function finish(res: http.ServerResponse, status: number): void {
  res.writeHead(status).end();
}

type VillageServer = { url: string; hadClient(): boolean; close(): Promise<void> };

export async function startServer({ port }: { port: number }): Promise<VillageServer> {
  const state = createVillage(gitProject);
  let allowedHosts = new Set<string>();
  const transcripts = new Map<string, { file: string; reader: TranscriptReader }>();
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
    if (body === undefined) {
      res.writeHead(413, { Connection: 'close' }).end();
      return;
    }
    let event: HookEvent;
    try {
      const json: unknown = JSON.parse(body);
      event = agent === 'claude' ? parseHookEvent(json) : agent === 'codex' ? parseCodexHook(json) : parseAgyHook(json);
    } catch (error) {
      const issues = error instanceof z.ZodError ? error.issues.map(({ code, path }) => ({ code, path })) : undefined;
      console.warn('Invalid hook payload', issues ?? (error instanceof Error ? error.name : error));
      return finish(res, 400);
    }
    const info = agent === 'claude' ? await registry.lookup(event.session_id) : undefined;
    applyEvent(state, event, Date.now(), info, agent);
    if (agent === 'claude' && event.transcript_path) await readTranscript(event.session_id, event.transcript_path);
    if (agent === 'codex' && ['SessionStart', 'UserPromptSubmit', 'Stop'].includes(event.hook_event_name)) {
      const { title, desktop } = await codexSession(event.session_id, event.transcript_path);
      applyCodexSession(state, event.session_id, title, desktop);
    }
    events.schedule();
    finish(res, 204);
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
    if (req.method === 'GET' && pathname === '/events') return events.open(res);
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
  const events = createEvents(() => JSON.stringify(snapshot(state)));
  const registry = watchRegistry(
    (sessions) => {
      applyRegistry(state, sessions, Date.now());
      events.schedule();
      // A session's registry status changes when it starts or ends a turn, which is when a new answer can appear.
      const reads = [...sessions].map(([sessionId, session]) =>
        readTranscript(sessionId, transcripts.get(sessionId)?.file ?? transcriptPath(session.cwd, sessionId)),
      );
      void Promise.all(reads).then(events.schedule, console.error);
    },
    (pid) => {
      endProcess(state, pid, Date.now());
      events.schedule();
    },
  );
  const ticker = setInterval(() => {
    const now = Date.now();
    tick(state, now);
    const sessionIds = new Set(
      [...state.offices.values()].flatMap((office) => (office.agent === 'claude' ? [...office.sessionIds] : [])),
    );
    for (const sessionId of transcripts.keys()) if (!sessionIds.has(sessionId)) transcripts.delete(sessionId);
    events.publish();
  }, tickInterval);

  async function close(): Promise<void> {
    clearInterval(ticker);
    registry.close();
    events.close();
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
  return { url: `http://127.0.0.1:${actualPort}`, hadClient: events.hadClient, close };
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
    if (!hasErrorCode(error, 'EADDRINUSE')) throw error;
    const url = `http://127.0.0.1:${villagePort}`;
    if (await isVillage(url)) {
      console.log(url);
      process.exit(0);
    }
    console.error(`Port ${villagePort} is used by another program.`);
    process.exit(1);
  }
}
