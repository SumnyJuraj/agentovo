import type { ServerResponse } from 'node:http';

const broadcastDelay = 60;
const pingInterval = 15_000;
// A restarted server sees its open tabs within the delay before opening the browser.
const reconnectDelay = 500;

export function createEvents(serialize: () => string) {
  const clients = new Set<ServerResponse>();
  let hadClient = false;
  let sent: string | undefined;
  let timer: NodeJS.Timeout | undefined;

  function write(data: string): void {
    for (const client of clients) {
      if (client.writableEnded || client.destroyed) clients.delete(client);
      else client.write(data);
    }
  }

  function publish(): void {
    if (clients.size === 0) return;
    const data = serialize();
    if (data === sent) return;
    sent = data;
    write(`data: ${data}\n\n`);
  }

  const pinger = setInterval(() => write(': ping\n\n'), pingInterval);

  return {
    hadClient: () => hadClient,
    open(res: ServerResponse): void {
      hadClient = true;
      clients.add(res);
      const remove = () => clients.delete(res);
      res.on('close', remove);
      res.on('error', remove);
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
      res.write(`retry: ${reconnectDelay}\n\ndata: ${serialize()}\n\n`);
    },
    schedule(): void {
      if (timer || clients.size === 0) return;
      timer = setTimeout(() => {
        timer = undefined;
        publish();
      }, broadcastDelay);
    },
    publish(): void {
      if (!timer) publish();
    },
    close(): void {
      clearInterval(pinger);
      clearTimeout(timer);
      for (const client of clients) client.end();
      clients.clear();
    },
  };
}
