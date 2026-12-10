import type { Office } from '../shared/village.ts';

// One house in the village: an office and, when houses are grouped by project, the other sessions of its project.
// Their main agents work in the house beside its own; their helpers join the house's helpers.
export type House = Office & { partners: Office[] };

const folderName = (folder: string): string => folder.split(/[\\/]/).pop() || folder;

// By session every office is a house. By project the offices of one git project share a house, led by its oldest
// live session; a session that leaves walks out of the house, and the house leaves with its last session.
export function groupHouses(offices: Office[], byProject: boolean): House[] {
  if (!byProject) return offices.map((o) => ({ ...o, partners: [] }));
  const groups = new Map<string, Office[]>();
  for (const o of offices) {
    const key = o.project || o.key;
    groups.set(key, [...(groups.get(key) ?? []), o]);
  }
  return [...groups].map(([project, list]) => {
    const lead = list.reduce((a, b) =>
      a.leaving !== b.leaving ? (a.leaving ? b : a) : b.startedAt < a.startedAt ? b : a,
    );
    const partners = list.filter((o) => o !== lead && !o.leaving);
    const key = `project:${project}`;
    if (!partners.length) return { ...lead, key, partners };
    return {
      ...lead,
      key,
      name: folderName(project),
      cwd: project,
      helpers: [...lead.helpers, ...partners.flatMap((o) => o.helpers)],
      tools: list.reduce((sum, o) => sum + o.tools, 0),
      partners,
    };
  });
}
