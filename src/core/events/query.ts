import { and, eq } from 'drizzle-orm';

import { db, sqlite } from '../db/client';
import {
  projectCommits,
  projectFileChanges,
  projectWebsiteVisits,
} from '../db/schema';
import {
  type EventAttributionRef,
  type EventKind,
  type EventsResponse,
  type FileChangeType,
} from '../../shared/types/event';
import { type EventFilters } from '../../shared/types/filters';
import { buildEventsQuery, flattenEventRow } from '../db/queries/events.mjs';
import {
  buildFilePathIncludePrefilter,
  makeFilePathPredicate,
} from './filepath-matcher';
import { makeUrlPredicate } from './url-matcher';
import { projectExists } from '../../main/services/project-query.service';

type UnifiedRow = {
  id: number;
  kind: EventKind;
  time: string;
  payload: string;
};

export function queryEvents(
  projectId: number,
  filters: EventFilters = {},
): EventsResponse {
  if (!projectExists(projectId)) throw new Error('project not found');

  const q = filters ?? {};
  const hasKinds = !!(q.kinds && q.kinds.length > 0);
  const hasChangeTypeFilter = !!(q.changeTypes && q.changeTypes.length > 0);
  const hasDirFilter = !!(q.directoryIds && q.directoryIds.length > 0);
  const hasRepoFilter = !!(q.repoIds && q.repoIds.length > 0);
  const hasProfileFilter = !!(q.browserProfileIds && q.browserProfileIds.length > 0);
  const filePathPredicate = q.filePath ? makeFilePathPredicate(q.filePath) : null;
  const urlPredicate = makeUrlPredicate(q.urlRules);
  const kindAllowed = (k: EventKind) => !hasKinds || q.kinds!.includes(k);

  const page = Math.max(1, parseInt(String(q.page ?? '1'), 10) || 1);
  const pageSize = Math.min(
    500,
    Math.max(1, parseInt(String(q.pageSize ?? '50'), 10) || 50),
  );

  if (filePathPredicate) {
    const wantFile =
      kindAllowed('file_change') && !hasRepoFilter && !hasProfileFilter;
    if (!wantFile) return { total: 0, page, pageSize, rows: [] };

    const where: string[] = ['pfc.project_id = ?'];
    const params: unknown[] = [projectId];
    if (q.start) {
      where.push('fc.time >= ?');
      params.push(q.start);
    }
    if (q.end) {
      where.push('fc.time <= ?');
      params.push(q.end);
    }
    if (hasDirFilter) {
      where.push(`fc.directory_id IN (${q.directoryIds!.map(() => '?').join(',')})`);
      params.push(...q.directoryIds!);
    }
    if (hasChangeTypeFilter) {
      where.push(`fc.change_type IN (${q.changeTypes!.map(() => '?').join(',')})`);
      params.push(...q.changeTypes!);
    }
    const prefilter = buildFilePathIncludePrefilter(q.filePath?.include, 'fc.filepath_norm');
    if (prefilter) {
      where.push(prefilter.clause);
      params.push(...prefilter.params);
    }

    const rows = sqlite
      .prepare(
        `SELECT fc.id AS id, fc.time AS time, fc.change_type AS changeType,
                fc.filename AS filename, fc.filepath AS filepath,
                fc.filepath_norm AS filepathNorm, d.path AS directory,
                fc.directory_id AS directoryId, fc.extra AS extra
           FROM project_file_changes pfc
           JOIN file_changes fc ON fc.id = pfc.file_change_id
           JOIN directories d   ON d.id = fc.directory_id
          WHERE ${where.join(' AND ')}
          ORDER BY fc.time DESC`,
      )
      .all(...params) as {
      id: number;
      time: string;
      changeType: FileChangeType;
      filename: string;
      filepath: string;
      filepathNorm: string;
      directory: string;
      directoryId: number;
      extra: string;
    }[];

    const filtered = rows.filter((r) => filePathPredicate(r.filepathNorm));
    const total = filtered.length;
    const offset = (page - 1) * pageSize;
    const pageRows = filtered.slice(offset, offset + pageSize).map((r) => ({
      id: r.id,
      kind: 'file_change' as const,
      time: r.time,
      changeType: r.changeType,
      filename: r.filename,
      filepath: r.filepath,
      directory: r.directory,
      directoryId: r.directoryId,
      extra: JSON.parse(r.extra),
    }));

    return { total, page, pageSize, rows: pageRows };
  }

  if (urlPredicate) {
    const wantVisit =
      kindAllowed('website_visit') &&
      !hasDirFilter &&
      !hasRepoFilter &&
      !hasChangeTypeFilter;
    if (!wantVisit) return { total: 0, page, pageSize, rows: [] };

    const where: string[] = ['pwv.project_id = ?'];
    const params: unknown[] = [projectId];
    if (q.start) {
      where.push('wv.time >= ?');
      params.push(q.start);
    }
    if (q.end) {
      where.push('wv.time <= ?');
      params.push(q.end);
    }
    if (hasProfileFilter) {
      where.push(
        `wv.browser_profile_id IN (${q.browserProfileIds!.map(() => '?').join(',')})`,
      );
      params.push(...q.browserProfileIds!);
    }

    const rows = sqlite
      .prepare(
        `SELECT wv.id AS id, wv.time AS time, wv.name AS name, wv.url AS url,
                bp.name AS browserProfile, wv.browser_profile_id AS browserProfileId,
                wv.extra AS extra
           FROM project_website_visits pwv
           JOIN website_visits wv   ON wv.id = pwv.website_visit_id
           JOIN browser_profiles bp ON bp.id = wv.browser_profile_id
          WHERE ${where.join(' AND ')}
          ORDER BY wv.time DESC`,
      )
      .all(...params) as {
      id: number;
      time: string;
      name: string | null;
      url: string;
      browserProfile: string;
      browserProfileId: number;
      extra: string;
    }[];

    const filtered = rows.filter((r) => urlPredicate(r.url));
    const total = filtered.length;
    const offset = (page - 1) * pageSize;
    const pageRows = filtered.slice(offset, offset + pageSize).map((r) => ({
      id: r.id,
      kind: 'website_visit' as const,
      time: r.time,
      name: r.name,
      url: r.url,
      browserProfile: r.browserProfile,
      browserProfileId: r.browserProfileId,
      extra: JSON.parse(r.extra),
    }));

    return { total, page, pageSize, rows: pageRows };
  }

  const built = buildEventsQuery(projectId, q);
  const total = (sqlite.prepare(built.countSql).get(...built.params) as { count: number })
    .count;
  const offset = (built.page - 1) * built.pageSize;
  const rows = sqlite
    .prepare(built.dataSql)
    .all(...built.params, built.pageSize, offset) as UnifiedRow[];

  return {
    total,
    page: built.page,
    pageSize: built.pageSize,
    rows: rows.map(flattenEventRow),
  };
}

export function deleteEventAttributions(
  projectId: number,
  items: EventAttributionRef[],
): { deleted: number } {
  const deleted = db.transaction((tx) => {
    let count = 0;
    for (const x of items) {
      if (x.kind === 'file_change') {
        count += tx
          .delete(projectFileChanges)
          .where(
            and(
              eq(projectFileChanges.projectId, projectId),
              eq(projectFileChanges.fileChangeId, x.id),
            ),
          )
          .run().changes;
      } else if (x.kind === 'website_visit') {
        count += tx
          .delete(projectWebsiteVisits)
          .where(
            and(
              eq(projectWebsiteVisits.projectId, projectId),
              eq(projectWebsiteVisits.websiteVisitId, x.id),
            ),
          )
          .run().changes;
      } else if (x.kind === 'commit') {
        count += tx
          .delete(projectCommits)
          .where(
            and(
              eq(projectCommits.projectId, projectId),
              eq(projectCommits.commitId, x.id),
            ),
          )
          .run().changes;
      } else {
        throw new Error('invalid kind');
      }
    }
    return count;
  });
  return { deleted };
}
