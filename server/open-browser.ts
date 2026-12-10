import { spawn } from 'node:child_process';

function command(url: string): [string, string[]] {
  if (process.platform === 'darwin') return ['open', [url]];
  // `start` takes its first quoted argument as the window title, hence the empty "".
  if (process.platform === 'win32') return ['cmd', ['/c', 'start', '""', url]];
  return ['xdg-open', [url]];
}

export function openBrowser(url: string): void {
  const [file, args] = command(url);
  const child = spawn(file, args, { detached: true, stdio: 'ignore', windowsVerbatimArguments: true });
  // The URL is printed on start, so a missing opener needs no message.
  child.on('error', () => {});
  child.unref();
}
