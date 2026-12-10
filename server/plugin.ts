// Registers and removes the Agentovo plugin through the `claude` CLI.

export async function ensurePlugin(): Promise<void> {
  throw new Error('not implemented');
}

export async function removePlugin(): Promise<void> {
  throw new Error('not implemented');
}

// `npm run unhook` runs this file directly.
if (import.meta.main) {
  await removePlugin();
}
