import fs from 'node:fs';
import path from 'node:path';

// The folder of the git project that holds `cwd`: its main worktree, so the linked worktrees of one repository share
// it. Outside git it is `cwd` itself; empty when `cwd` is unknown. `.git` is read as git reads it: a folder, or a file
// `gitdir: <path>` whose target holds `commondir` in a linked worktree (a submodule has none and is its own project).
export function gitProject(cwd: string): string {
  if (!cwd) return '';
  for (let dir = cwd; ; dir = path.dirname(dir)) {
    const dotGit = path.join(dir, '.git');
    const stat = fs.statSync(dotGit, { throwIfNoEntry: false });
    if (stat?.isDirectory()) return dir;
    if (stat?.isFile()) {
      const link = /^gitdir:\s*(.+)$/m.exec(fs.readFileSync(dotGit, 'utf8'))?.[1];
      if (!link) return dir;
      const gitDir = path.resolve(dir, link.trim());
      const commonFile = path.join(gitDir, 'commondir');
      if (!fs.existsSync(commonFile)) return dir;
      const common = path.resolve(gitDir, fs.readFileSync(commonFile, 'utf8').trim());
      return path.basename(common) === '.git' ? path.dirname(common) : common;
    }
    if (path.dirname(dir) === dir) return cwd;
  }
}
