const FAMILIES = ['fable', 'mythos', 'opus', 'sonnet', 'haiku'] as const;

export type Family = (typeof FAMILIES)[number];

export type Model = { family: Family; label: string };

// Reads the family and a short label from a raw model id such as `claude-opus-4-7[1m]` or `claude-3-5-haiku-20241022`.
// An unknown id gets the Sonnet look.
export function parseModel(id: string): Model {
  const m = id.toLowerCase();
  const family = FAMILIES.find((f) => m.includes(f));
  if (!family) return { family: 'sonnet', label: id.replace(/^claude-/, '') };
  const v = m.match(new RegExp(`${family}-(\\d{1,2})(?!\\d)(?:-(\\d{1,2})(?!\\d))?`));
  let version = v?.[1] ? v[1] + (v[2] ? `.${v[2]}` : '') : '';
  if (!version) {
    const prefixMatch = m.match(/claude-(\d)-(\d)-/);
    if (prefixMatch) version = `${prefixMatch[1]}.${prefixMatch[2]}`;
  }
  const name = family.charAt(0).toUpperCase() + family.slice(1);
  return { family, label: version ? `${name} ${version}` : name };
}

// The strongest model of Codex and of Antigravity, which gets the top look as Fable does for Claude.
const TOP_MODELS = { codex: 'astra', agy: 'argon' } as const;

export const isTopModel = (agent: keyof typeof TOP_MODELS, id: string): boolean =>
  id.toLowerCase().includes(TOP_MODELS[agent]);
