import { homedir, platform } from 'node:os';
import { join } from 'node:path';

const APP_NAME = 'hardly-working';

/** @public Part of the app-paths API (see app-paths.d.mts); currently used in-file. */
export function userDataDir() {
  const p = platform();
  if (p === 'darwin') {
    return join(homedir(), 'Library', 'Application Support', APP_NAME);
  }
  if (p === 'win32') {
    const appData = process.env.APPDATA;
    if (!appData) throw new Error('APPDATA env var not set');
    return join(appData, APP_NAME);
  }
  const xdg = process.env.XDG_CONFIG_HOME;
  return join(xdg || join(homedir(), '.config'), APP_NAME);
}

export const DB_DIR = join(userDataDir(), 'data');
export const DB_PATH = join(DB_DIR, 'activity.sqlite');
