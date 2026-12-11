import type { Helper, Office } from '../shared/village.ts';

// One house in the village: an office and, when houses are grouped by project, the other sessions of its project.
// Their main agents work in the house beside its own; their helpers join the house's helpers.
export type HouseHelper = Helper & { owner: string };
export type House = Omit<Office, 'helpers'> & { leadKey: string; partners: Office[]; helpers: HouseHelper[] };

const folderName = (folder: string): string => folder.split(/[\\/]/).pop() || folder;
const ownedHelpers = (o: Office): HouseHelper[] => o.helpers.map((h) => ({ ...h, owner: o.key }));
export const helperKey = (owner: string, id: string): string => `helper:${JSON.stringify([owner, id])}`;

// By session every office is a house. By project the offices of one git project share a house, led by its oldest
// live session; a session that leaves walks out of the house, and the house leaves with its last session.
export function groupHouses(offices: Office[], byProject: boolean): House[] {
  if (!byProject) return offices.map((o) => ({ ...o, leadKey: o.key, partners: [], helpers: ownedHelpers(o) }));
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
    const house = {
      ...lead,
      key: `project:${project}`,
      leadKey: lead.key,
      partners,
      helpers: [lead, ...partners].flatMap(ownedHelpers),
    };
    if (!partners.length) return house;
    return {
      ...house,
      name: folderName(project),
      cwd: project,
      todos: [...lead.todos, ...partners.flatMap((o) => o.todos)],
      tools: list.reduce((sum, o) => sum + o.tools, 0),
    };
  });
}

export function waitingResidents(offices: Office[]): { key: string; name: string; since: number }[] {
  return offices
    .filter((o) => !o.leaving)
    .flatMap((o) => [
      ...(o.activity.kind === 'asking' ? [{ key: o.key, name: o.name, since: o.activity.since }] : []),
      ...o.helpers
        .filter((h) => h.activity.kind === 'asking')
        .map((h) => ({ key: helperKey(o.key, h.id), name: h.type || o.name, since: h.activity.since })),
    ]);
}
