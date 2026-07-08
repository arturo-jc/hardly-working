// Shared SQL builders for project-attributed event queries.
//
// Two consumers exist today:
//   - `buildEventsQuery` — count + paged-data pair that UNION ALLs the three
//     per-kind selects, each emitting `{id, kind, time, payload}` where payload
//     is a JSON string carrying the kind-specific columns. Used by the TS main
//     process (Drizzle/better-sqlite3) and the Node-pure diagnostics core
//     (libsql).
//   - `buildEventDayCountsQuery` — UNION ALLs `{time, kind}` per kind (no
//     dimension JOINs), wrapped in `date(time, 'localtime')` bucketing for the
//     activity heatmap.
//
// Both share `getIncludedKinds` (cross-kind suppression) and the per-kind
// WHERE-fragment builders. JS-side post-filters (filePath glob, urlRules) are
// NOT handled here; callers that need them apply their own predicates after
// fetching rows. The TS-side fast paths in core/events/query.ts also reuse the
// per-kind WHERE helpers exported here.

const ALL_KINDS = ['file_change', 'website_visit', 'commit'];

function inPlaceholders(values) {
  return values.map(() => '?').join(',');
}

function clampPage(raw) {
  return Math.max(1, Number.parseInt(String(raw ?? '1'), 10) || 1);
}

function clampPageSize(raw) {
  return Math.min(
    500,
    Math.max(1, Number.parseInt(String(raw ?? '50'), 10) || 50),
  );
}

// Cross-kind suppression: a filter that targets one kind's dimension table
// (e.g. `repoIds`) excludes the arms that have no such dimension.
export function getIncludedKinds(filters = {}) {
  const kindSet = new Set(
    filters.kinds && filters.kinds.length > 0 ? filters.kinds : ALL_KINDS,
  );
  const hasDir = (filters.directoryIds?.length ?? 0) > 0;
  const hasRepo = (filters.repoIds?.length ?? 0) > 0;
  const hasProfile = (filters.browserProfileIds?.length ?? 0) > 0;
  const hasChangeType = (filters.changeTypes?.length ?? 0) > 0;

  return {
    file_change: kindSet.has('file_change') && !hasRepo && !hasProfile,
    website_visit:
      kindSet.has('website_visit') && !hasDir && !hasRepo && !hasChangeType,
    commit: kindSet.has('commit') && !hasDir && !hasProfile && !hasChangeType,
  };
}

export function buildFileChangeWhere(projectId, filters = {}) {
  const where = ['pfc.project_id = ?'];
  const params = [projectId];
  if (filters.start) {
    where.push('fc.time >= ?');
    params.push(filters.start);
  }
  if (filters.end) {
    where.push('fc.time <= ?');
    params.push(filters.end);
  }
  if (filters.directoryIds && filters.directoryIds.length > 0) {
    where.push(`fc.directory_id IN (${inPlaceholders(filters.directoryIds)})`);
    params.push(...filters.directoryIds);
  }
  if (filters.changeTypes && filters.changeTypes.length > 0) {
    where.push(`fc.change_type IN (${inPlaceholders(filters.changeTypes)})`);
    params.push(...filters.changeTypes);
  }
  return { where: where.join(' AND '), params };
}

export function buildWebsiteVisitWhere(projectId, filters = {}) {
  const where = ['pwv.project_id = ?'];
  const params = [projectId];
  if (filters.start) {
    where.push('wv.time >= ?');
    params.push(filters.start);
  }
  if (filters.end) {
    where.push('wv.time <= ?');
    params.push(filters.end);
  }
  if (filters.browserProfileIds && filters.browserProfileIds.length > 0) {
    where.push(
      `wv.browser_profile_id IN (${inPlaceholders(filters.browserProfileIds)})`,
    );
    params.push(...filters.browserProfileIds);
  }
  return { where: where.join(' AND '), params };
}

/** @public Part of the shared events-query API (see events.d.mts); currently used in-file. */
export function buildCommitWhere(projectId, filters = {}) {
  const where = ['pc.project_id = ?'];
  const params = [projectId];
  if (filters.start) {
    where.push('c.time >= ?');
    params.push(filters.start);
  }
  if (filters.end) {
    where.push('c.time <= ?');
    params.push(filters.end);
  }
  if (filters.repoIds && filters.repoIds.length > 0) {
    where.push(`c.repo_id IN (${inPlaceholders(filters.repoIds)})`);
    params.push(...filters.repoIds);
  }
  return { where: where.join(' AND '), params };
}

export function buildEventsQuery(projectId, filters = {}) {
  const included = getIncludedKinds(filters);
  const params = [];
  const parts = [];

  if (included.file_change) {
    const w = buildFileChangeWhere(projectId, filters);
    parts.push(
      `SELECT fc.id AS id, 'file_change' AS kind, fc.time AS time,
              json_object('changeType', fc.change_type, 'filename', fc.filename,
                          'filepath', fc.filepath, 'directory', d.path,
                          'directoryId', fc.directory_id, 'extra', json(fc.extra)) AS payload
         FROM project_file_changes pfc
         JOIN file_changes fc ON fc.id = pfc.file_change_id
         JOIN directories d   ON d.id = fc.directory_id
        WHERE ${w.where}`,
    );
    params.push(...w.params);
  }

  if (included.website_visit) {
    const w = buildWebsiteVisitWhere(projectId, filters);
    parts.push(
      `SELECT wv.id AS id, 'website_visit' AS kind, wv.time AS time,
              json_object('name', wv.name, 'url', wv.url,
                          'browserProfile', bp.name, 'browserProfileId', wv.browser_profile_id,
                          'extra', json(wv.extra)) AS payload
         FROM project_website_visits pwv
         JOIN website_visits wv  ON wv.id = pwv.website_visit_id
         JOIN browser_profiles bp ON bp.id = wv.browser_profile_id
        WHERE ${w.where}`,
    );
    params.push(...w.params);
  }

  if (included.commit) {
    const w = buildCommitWhere(projectId, filters);
    parts.push(
      `SELECT c.id AS id, 'commit' AS kind, c.time AS time,
              json_object('hash', c.hash, 'message', c.message,
                          'description', c.description, 'repo', r.path,
                          'repoId', c.repo_id, 'extra', json(c.extra)) AS payload
         FROM project_commits pc
         JOIN commits c ON c.id = pc.commit_id
         JOIN repos r   ON r.id = c.repo_id
        WHERE ${w.where}`,
    );
    params.push(...w.params);
  }

  const querySql =
    parts.length === 0
      ? `SELECT NULL AS id, NULL AS kind, NULL AS time, NULL AS payload WHERE 0`
      : parts.join(' UNION ALL ');

  return {
    countSql: `SELECT COUNT(*) AS count FROM (${querySql})`,
    dataSql: `${querySql} ORDER BY time DESC LIMIT ? OFFSET ?`,
    params,
    page: clampPage(filters.page),
    pageSize: clampPageSize(filters.pageSize),
  };
}

// Same union SQL as buildEventsQuery but without LIMIT/OFFSET, ordered ASC.
// Used by the activity-periods resolver when it needs full event payloads
// to attach to each period (day-view); week-view stays on the lean Drizzle
// path that fetches only `{time, kind}`.
export function buildEventsRangeQuery(projectId, filters = {}) {
  const built = buildEventsQuery(projectId, filters);
  // buildEventsQuery's dataSql has `... ORDER BY time DESC LIMIT ? OFFSET ?`.
  // Strip that suffix and reorder ASC.
  const dataSql = built.dataSql.replace(
    / ORDER BY time DESC LIMIT \? OFFSET \?$/,
    ' ORDER BY time ASC',
  );
  return { sql: dataSql, params: built.params };
}

export function buildEventDayCountsQuery(projectId, filters = {}) {
  const included = getIncludedKinds(filters);
  const params = [];
  const parts = [];

  if (included.file_change) {
    const w = buildFileChangeWhere(projectId, filters);
    parts.push(
      `SELECT fc.time AS time, 'file_change' AS kind
         FROM project_file_changes pfc
         JOIN file_changes fc ON fc.id = pfc.file_change_id
        WHERE ${w.where}`,
    );
    params.push(...w.params);
  }

  if (included.website_visit) {
    const w = buildWebsiteVisitWhere(projectId, filters);
    parts.push(
      `SELECT wv.time AS time, 'website_visit' AS kind
         FROM project_website_visits pwv
         JOIN website_visits wv ON wv.id = pwv.website_visit_id
        WHERE ${w.where}`,
    );
    params.push(...w.params);
  }

  if (included.commit) {
    const w = buildCommitWhere(projectId, filters);
    parts.push(
      `SELECT c.time AS time, 'commit' AS kind
         FROM project_commits pc
         JOIN commits c ON c.id = pc.commit_id
        WHERE ${w.where}`,
    );
    params.push(...w.params);
  }

  if (parts.length === 0) {
    return { sql: `SELECT NULL AS day, NULL AS kind, 0 AS count WHERE 0`, params };
  }

  const inner = parts.join(' UNION ALL ');
  const sql = `SELECT date(time, 'localtime') AS day, kind, COUNT(*) AS count
                 FROM (${inner})
                GROUP BY day, kind
                ORDER BY day, kind`;
  return { sql, params };
}

export function flattenEventRow(row) {
  const payload = typeof row.payload === 'string' ? JSON.parse(row.payload) : (row.payload ?? {});
  return { id: row.id, kind: row.kind, time: row.time, ...payload };
}
