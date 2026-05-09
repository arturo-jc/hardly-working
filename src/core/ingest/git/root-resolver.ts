import { execFileSync } from 'node:child_process';

export function resolveGitRoot(path: string): string | null {
  try {
    const out = execFileSync('git', ['-C', path, 'rev-parse', '--show-toplevel'], {
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString('utf8')
      .trim();
    return out || null;
  } catch {
    return null;
  }
}
