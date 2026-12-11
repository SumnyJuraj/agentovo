import fs from 'node:fs';
import path from 'node:path';
import { hasErrorCode } from './errors.ts';

const projects = new Map<string, string>();
const cacheSize = 256;

// Linked worktrees share the main worktree's folder. A submodule or non-git folder forms its own project.
export function gitProject(cwd: string): string {
  if (!cwd) return '';
  const cached = projects.get(cwd);
  if (cached !== undefined) return cached;
  const project = findProject(cwd);
  const first = projects.keys().next().value;
  if (projects.size >= cacheSize && first !== undefined) projects.delete(first);
  projects.set(cwd, project);
  return project;
}

function findProject(cwd: string): string {
  for (let dir = cwd; ; dir = path.dirname(dir)) {
    const dotGit = path.join(dir, '.git');
    try {
      const stat = fs.statSync(dotGit, { throwIfNoEntry: false });
      if (stat?.isDirectory()) return dir;
      if (stat?.isFile()) return worktreeProject(dir, dotGit);
    } catch (error) {
      if (!hasErrorCode(error, 'ENOENT')) console.warn(`Cannot resolve git project at ${dotGit}`, error);
      return dir;
    }
    if (path.dirname(dir) === dir) return cwd;
  }
}

function worktreeProject(dir: string, dotGit: string): string {
  const link = /^gitdir:\s*(.+)$/m.exec(fs.readFileSync(dotGit, 'utf8'))?.[1];
  if (!link) return dir;
  const gitDir = path.resolve(dir, link.trim());
  let commonDir: string;
  try {
    commonDir = fs.readFileSync(path.join(gitDir, 'commondir'), 'utf8').trim();
  } catch (error) {
    if (hasErrorCode(error, 'ENOENT')) return dir;
    throw error;
  }
  if (!commonDir) return dir;
  const common = path.resolve(gitDir, commonDir);
  return path.basename(common) === '.git' ? path.dirname(common) : common;
}
