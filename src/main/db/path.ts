import { homedir, platform } from 'node:os';
import { join } from 'node:path';

// Mirrors Electron's `app.getPath('userData')` semantics so we can reach the
// same SQLite file from contexts where Electron isn't available (drizzle-kit
// running at predev/prebuild). Keep `name` here in sync with `package.json`.
const APP_NAME = 'hardly-working';

export function userDataDir(): string {
  const p = platform();
  if (p === 'darwin') {
    return join(homedir(), 'Library', 'Application Support', APP_NAME);
  }
  if (p === 'win32') {
    const appData = process.env['APPDATA'];
    if (!appData) throw new Error('APPDATA env var not set');
    return join(appData, APP_NAME);
  }
  const xdg = process.env['XDG_CONFIG_HOME'];
  return join(xdg || join(homedir(), '.config'), APP_NAME);
}

export const DB_DIR = join(userDataDir(), 'data');
export const DB_PATH = join(DB_DIR, 'activity.sqlite');
