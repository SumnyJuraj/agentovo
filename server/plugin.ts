// Registers and removes the Agentovo plugin through the `claude` CLI. Claude Code owns its settings files; this module only reads them.
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { claudeDir } from './claude-dir.ts';

const repoRoot = path.resolve(import.meta.dirname, '..');

const PLUGIN = 'agentovo@agentovo';
const MARKETPLACE = 'agentovo';

const settingsSchema = z.looseObject({
  enabledPlugins: z.record(z.string(), z.boolean()).optional(),
  extraKnownMarketplaces: z
    .record(z.string(), z.looseObject({ source: z.looseObject({ path: z.string().optional() }) }))
    .optional(),
});

type Settings = z.infer<typeof settingsSchema>;

async function readSettings(settingsPath: string): Promise<Settings> {
  try {
    return settingsSchema.parse(JSON.parse(await readFile(settingsPath, 'utf8')));
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return {};
    throw error;
  }
}

function marketplaceEntry(settings: Settings) {
  return settings.extraKnownMarketplaces?.[MARKETPLACE];
}

function hasRegistration(settings: Settings, root: string): boolean {
  return settings.enabledPlugins?.[PLUGIN] === true && marketplaceEntry(settings)?.source.path === root;
}

export async function isRegistered(settingsPath: string, root: string): Promise<boolean> {
  return hasRegistration(await readSettings(settingsPath), root);
}

type Outcome = { found: false } | { found: true; ok: boolean; stderr: string };

function run(command: string, args: string[], verbatim: boolean): Promise<Outcome> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsVerbatimArguments: verbatim });
    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on('error', () => resolve({ found: false }));
    // cmd.exe exits with 9009 when the command is not recognized.
    child.on('close', (code) =>
      resolve(code === 9009 && verbatim ? { found: false } : { found: true, ok: code === 0, stderr }),
    );
  });
}

async function claude(args: string[]): Promise<Outcome> {
  if (process.platform !== 'win32') return run('claude', args, false);
  const exe = await run('claude.exe', args, false);
  if (exe.found) return exe;
  return run('cmd', ['/c', 'claude.cmd', ...args.map((arg) => `"${arg}"`)], true);
}

async function claudeOrThrow(args: string[]): Promise<boolean> {
  const outcome = await claude(args);
  if (!outcome.found) return false;
  if (!outcome.ok) throw new Error(`claude ${args.join(' ')} failed: ${outcome.stderr.trim()}`);
  return true;
}

function printManualSteps(root: string): void {
  console.log(
    `claude not found. In a Claude Code session type: /plugin marketplace add ${root} then /plugin install ${PLUGIN}`,
  );
}

export async function ensurePlugin(): Promise<void> {
  const settings = await readSettings(path.join(claudeDir, 'settings.json'));
  if (hasRegistration(settings, repoRoot)) return;

  const entry = marketplaceEntry(settings);
  const marketplaceReady = entry?.source.path === repoRoot;
  if (entry !== undefined && !marketplaceReady) {
    if (!(await claudeOrThrow(['plugin', 'marketplace', 'remove', MARKETPLACE]))) return printManualSteps(repoRoot);
  }
  if (!marketplaceReady) {
    if (!(await claudeOrThrow(['plugin', 'marketplace', 'add', repoRoot]))) return printManualSteps(repoRoot);
  }
  if (!(await claudeOrThrow(['plugin', 'install', PLUGIN]))) return printManualSteps(repoRoot);
  console.log('Agentovo plugin installed. Running sessions need /reload-plugins.');
}

export async function removePlugin(): Promise<void> {
  const settings = await readSettings(path.join(claudeDir, 'settings.json'));
  if (marketplaceEntry(settings) === undefined) return;
  if (!(await claudeOrThrow(['plugin', 'marketplace', 'remove', MARKETPLACE]))) {
    console.log(`claude not found. In a Claude Code session run: /plugin marketplace remove ${MARKETPLACE}`);
  }
}

// `npm run unhook` runs this file directly.
if (import.meta.main) {
  await removePlugin();
}
