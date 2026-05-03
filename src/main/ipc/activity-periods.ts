import { ipcMain } from 'electron';
import { eq } from 'drizzle-orm';

import { db } from '../db';
import { projects } from '../db/schema';
import { IPC } from '../../shared/ipc';
import { resolveActivityPeriods } from '../services/activity-period.service';

ipcMain.handle(
  IPC.ACTIVITY_PERIODS_RESOLVE,
  (_event, projectId: number, start: string, end: string) => {
    return resolveActivityPeriods(projectId, start, end);
  },
);

// `created_at` is stored via SQLite's `datetime('now')` which returns
// `YYYY-MM-DD HH:MM:SS`. The resolver wants ISO-8601, so we convert here.
function toIsoUtc(sqliteDatetime: string): string {
  return new Date(sqliteDatetime.replace(' ', 'T') + 'Z').toISOString();
}

ipcMain.handle(
  IPC.ACTIVITY_PERIODS_TOTAL_DURATION,
  (_event, projectId: number, start: string | null, end: string) => {
    let resolvedStart: string;
    if (start === null) {
      const row = db
        .select({ createdAt: projects.createdAt })
        .from(projects)
        .where(eq(projects.id, projectId))
        .get();
      if (!row) throw new Error('project not found');
      resolvedStart = toIsoUtc(row.createdAt);
    } else {
      resolvedStart = start;
    }
    const { periods } = resolveActivityPeriods(projectId, resolvedStart, end);
    const totalSeconds = periods.reduce((acc, p) => acc + p.durationSeconds, 0);
    return { totalSeconds };
  },
);
