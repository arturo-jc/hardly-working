import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';

import { db } from '../../core/db/client';
import { browserProfiles } from '../../core/db/schema';
import type { Logger } from '../../shared/logger';

type ChromeRootEntry = { root: string; browser: string };

function chromeRoots(): ChromeRootEntry[] {
  const home = homedir();
  const p = platform();
  if (p === 'linux') {
    return [
      { root: join(home, '.config', 'google-chrome'), browser: 'Chrome' },
    ];
  }
  if (p === 'darwin') {
    return [
      {
        root: join(home, 'Library', 'Application Support', 'Google', 'Chrome'),
        browser: 'Chrome',
      },
    ];
  }
  if (p === 'win32') {
    const localAppData = process.env['LOCALAPPDATA'];
    if (!localAppData) return [];
    return [
      {
        root: join(localAppData, 'Google', 'Chrome', 'User Data'),
        browser: 'Chrome',
      },
    ];
  }
  return [];
}

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function isProfileDir(name: string): boolean {
  return name === 'Default' || /^Profile \d+$/.test(name);
}

type DisplayNameLookup = Map<string, string>;

function readLocalStateNames(root: string): DisplayNameLookup {
  const out: DisplayNameLookup = new Map();
  const localStatePath = join(root, 'Local State');
  if (!existsSync(localStatePath)) return out;
  try {
    const raw = readFileSync(localStatePath, 'utf8');
    const parsed = JSON.parse(raw) as {
      profile?: { info_cache?: Record<string, { name?: string }> };
    };
    const cache = parsed.profile?.info_cache ?? {};
    for (const [dirName, info] of Object.entries(cache)) {
      if (info && typeof info.name === 'string' && info.name.trim()) {
        out.set(dirName, info.name.trim());
      }
    }
  } catch {
    // ignore malformed Local State
  }
  return out;
}

export type DiscoverySummary = {
  discovered: number;
  inserted: number;
  updatedNames: number;
};

export function discoverBrowserProfiles(log?: Logger): DiscoverySummary {
  let discovered = 0;
  let inserted = 0;
  let updatedNames = 0;

  for (const { root, browser } of chromeRoots()) {
    if (!isDirectory(root)) continue;
    const nameLookup = readLocalStateNames(root);

    let entries: string[];
    try {
      entries = readdirSync(root);
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (!isProfileDir(entry)) continue;
      const profilePath = join(root, entry);
      if (!isDirectory(profilePath)) continue;
      if (!existsSync(join(profilePath, 'History'))) continue;

      discovered += 1;
      const displayName =
        nameLookup.get(entry) ?? `${browser} — ${entry}`;

      const result = db
        .insert(browserProfiles)
        .values({ name: displayName, path: profilePath })
        .onConflictDoNothing()
        .returning({ id: browserProfiles.id })
        .get();

      if (result) {
        inserted += 1;
      } else {
        const existing = db
          .select({ id: browserProfiles.id, name: browserProfiles.name })
          .from(browserProfiles)
          .where(eq(browserProfiles.path, profilePath))
          .get();
        if (existing && existing.name !== displayName) {
          db.update(browserProfiles)
            .set({ name: displayName })
            .where(eq(browserProfiles.id, existing.id))
            .run();
          updatedNames += 1;
        }
      }
    }
  }

  log?.info(
    { discovered, inserted, updatedNames },
    'browser-profile-discovery: completed scan',
  );

  return { discovered, inserted, updatedNames };
}

export function listBrowserProfiles() {
  return db
    .select()
    .from(browserProfiles)
    .orderBy(browserProfiles.name)
    .all();
}
