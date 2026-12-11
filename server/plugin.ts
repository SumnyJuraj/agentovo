// Registers and removes the Agentovo plugin through the `claude` CLI. Claude Code owns its settings files; this module only reads them.
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { claudeDir } from './claude-dir.ts';
import { hasErrorCode } from './errors.ts';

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
    if (hasErrorCode(error, 'ENOENT')) return {};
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

type Outcome = { found: false } | { found: true; ok: boolean; stdout: string; stderr: string };

function run(command: string, args: string[], verbatim: boolean): Promise<Outcome> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsVerbatimArguments: verbatim });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on('error', (error: NodeJS.ErrnoException) =>
      resolve(error.code === 'ENOENT' ? { found: false } : { found: true, ok: false, stdout, stderr: error.message }),
    );
    // cmd.exe exits with 9009 when the command is not recognized.
    child.on('close', (code) =>
      resolve(code === 9009 && verbatim ? { found: false } : { found: true, ok: code === 0, stdout, stderr }),
    );
  });
}

async function cli(command: string, args: string[]): Promise<Outcome> {
  if (process.platform !== 'win32') return run(command, args, false);
  const exe = await run(`${command}.exe`, args, false);
  if (exe.found) return exe;
  return run('cmd', ['/c', `${command}.cmd`, ...args.map((arg) => `"${arg}"`)], true);
}

async function commandOutput(command: string, args: string[]): Promise<string | undefined> {
  const outcome = await cli(command, args);
  if (!outcome.found) return undefined;
  if (!outcome.ok) throw new Error(`${command} ${args.join(' ')} failed: ${(outcome.stderr || outcome.stdout).trim()}`);
  return outcome.stdout;
}

async function claudeOrThrow(args: string[]): Promise<boolean> {
  return (await commandOutput('claude', args)) !== undefined;
}

function printManualSteps(root: string): void {
  console.log(
    `claude not found. In a Claude Code session type: /plugin marketplace add ${root} then /plugin install ${PLUGIN}`,
  );
}

export async function ensurePlugin(): Promise<void> {
  const settings = await readSettings(path.join(claudeDir(), 'settings.json'));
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

async function removePlugin(): Promise<void> {
  const settings = await readSettings(path.join(claudeDir(), 'settings.json'));
  if (marketplaceEntry(settings) === undefined) return;
  if (!(await claudeOrThrow(['plugin', 'marketplace', 'remove', MARKETPLACE]))) {
    console.log(`claude not found. In a Claude Code session run: /plugin marketplace remove ${MARKETPLACE}`);
  }
}

const codexMarketplaces = z.object({
  marketplaces: z.array(z.object({ name: z.string(), root: z.string() })),
});
const codexPlugins = z.object({
  installed: z.array(z.object({ pluginId: z.string(), enabled: z.boolean() })),
});
const agyPlugins = z.array(z.object({ name: z.string(), enabled: z.boolean() }));

async function configuredCodexMarketplace() {
  const output = await commandOutput('codex', ['plugin', 'marketplace', 'list', '--json']);
  if (output === undefined) return undefined;
  return codexMarketplaces.parse(JSON.parse(output)).marketplaces.find(({ name }) => name === MARKETPLACE) ?? null;
}

async function installedCodexPlugin() {
  const output = await commandOutput('codex', ['plugin', 'list', '--marketplace', MARKETPLACE, '--json']);
  if (output === undefined) return undefined;
  return codexPlugins.parse(JSON.parse(output)).installed.find(({ pluginId }) => pluginId === PLUGIN);
}

async function ensureCodexPlugin(): Promise<void> {
  const marketplace = await configuredCodexMarketplace();
  if (marketplace === undefined) return;
  const source = path.resolve(marketplace?.root ?? repoRoot);
  if (marketplace && source !== repoRoot) {
    await commandOutput('codex', ['plugin', 'marketplace', 'remove', MARKETPLACE]);
  }
  if (!marketplace || source !== repoRoot) {
    await commandOutput('codex', ['plugin', 'marketplace', 'add', repoRoot]);
  }
  const installed = await installedCodexPlugin();
  // Codex runs a copy of the plugin, so every start copies the repo's current files again.
  await commandOutput('codex', ['plugin', 'add', PLUGIN]);
  if (!installed?.enabled) console.log('Trust the Agentovo hooks once in Codex /hooks or in desktop Settings > Hooks.');
}

async function removeCodexPlugin(): Promise<void> {
  if (await installedCodexPlugin()) await commandOutput('codex', ['plugin', 'remove', PLUGIN]);
  if (await configuredCodexMarketplace())
    await commandOutput('codex', ['plugin', 'marketplace', 'remove', MARKETPLACE]);
}

async function agyPlugin() {
  const output = await commandOutput('agy', ['plugin', 'list', '--json']);
  if (output === undefined) return undefined;
  return agyPlugins.parse(JSON.parse(output)).find(({ name }) => name === MARKETPLACE) ?? null;
}

async function ensureAgyPlugin(): Promise<void> {
  const plugin = await agyPlugin();
  if (plugin === undefined) return;
  // agy runs a copy of the plugin, so every start copies the repo's current files again; the copy keeps its enabled state.
  await commandOutput('agy', ['plugin', 'install', path.join(repoRoot, 'agy-plugin')]);
  if (plugin && !plugin.enabled) await commandOutput('agy', ['plugin', 'enable', MARKETPLACE]);
}

async function removeAgyPlugin(): Promise<void> {
  if (await agyPlugin()) await commandOutput('agy', ['plugin', 'uninstall', MARKETPLACE]);
}

export async function ensurePlugins(): Promise<void> {
  await ensurePlugin();
  await Promise.all([ensureCodexPlugin().catch(console.warn), ensureAgyPlugin().catch(console.warn)]);
}

// `npm run unhook` runs this file directly.
if (import.meta.main) {
  await Promise.all([removePlugin(), removeCodexPlugin(), removeAgyPlugin()]);
}
