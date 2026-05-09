// Shared SQL builder for the unified events query.
//
// Produces a count + paged-data pair of statements that UNION ALL the three
// per-kind selects, each emitting `{id, kind, time, payload}` where `payload`
// is a JSON string carrying the kind-specific columns. Both the TS main
// process (Drizzle/better-sqlite3) and the Node-pure diagnostics core (libsql)
// consume the same SQL.
//
// JS-side post-filters (filePath glob, urlRules) are NOT handled here; callers
// that need them apply their own predicates after fetching rows.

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

export function buildEventsQuery(projectId, filters = {}) {
  const kindSet = new Set(filters.kinds && filters.kinds.length > 0 ? filters.kinds : ALL_KINDS);

  const dirIds = filters.directoryIds ?? [];
  const repoIds = filters.repoIds ?? [];
  const profileIds = filters.browserProfileIds ?? [];
  const changeTypes = filters.changeTypes ?? [];
  const hasDir = dirIds.length > 0;
  const hasRepo = repoIds.length > 0;
  const hasProfile = profileIds.length > 0;
  const hasChangeType = changeTypes.length > 0;

  const wantFile = kindSet.has('file_change') && !hasRepo && !hasProfile;
  const wantVisit =
    kindSet.has('website_visit') && !hasDir && !hasRepo && !hasChangeType;
  const wantCommit =
    kindSet.has('commit') && !hasDir && !hasProfile && !hasChangeType;

  const params = [];
  const parts = [];

  function addTimeWhere(alias, where) {
    if (filters.start) {
      where.push(`${alias}.time >= ?`);
      params.push(filters.start);
    }
    if (filters.end) {
      where.push(`${alias}.time <= ?`);
      params.push(filters.end);
    }
  }

  if (wantFile) {
    const where = ['pfc.project_id = ?'];
    params.push(projectId);
    addTimeWhere('fc', where);
    if (hasDir) {
      where.push(`fc.directory_id IN (${inPlaceholders(dirIds)})`);
      params.push(...dirIds);
    }
    if (hasChangeType) {
      where.push(`fc.change_type IN (${inPlaceholders(changeTypes)})`);
      params.push(...changeTypes);
    }
    parts.push(
      `SELECT fc.id AS id, 'file_change' AS kind, fc.time AS time,
              json_object('changeType', fc.change_type, 'filename', fc.filename,
                          'filepath', fc.filepath, 'directory', d.path,
                          'directoryId', fc.directory_id, 'extra', json(fc.extra)) AS payload
         FROM project_file_changes pfc
         JOIN file_changes fc ON fc.id = pfc.file_change_id
         JOIN directories d   ON d.id = fc.directory_id
        WHERE ${where.join(' AND ')}`,
    );
  }

  if (wantVisit) {
    const where = ['pwv.project_id = ?'];
    params.push(projectId);
    addTimeWhere('wv', where);
    if (hasProfile) {
      where.push(`wv.browser_profile_id IN (${inPlaceholders(profileIds)})`);
      params.push(...profileIds);
    }
    parts.push(
      `SELECT wv.id AS id, 'website_visit' AS kind, wv.time AS time,
              json_object('name', wv.name, 'url', wv.url,
                          'browserProfile', bp.name, 'browserProfileId', wv.browser_profile_id,
                          'extra', json(wv.extra)) AS payload
         FROM project_website_visits pwv
         JOIN website_visits wv  ON wv.id = pwv.website_visit_id
         JOIN browser_profiles bp ON bp.id = wv.browser_profile_id
        WHERE ${where.join(' AND ')}`,
    );
  }

  if (wantCommit) {
    const where = ['pc.project_id = ?'];
    params.push(projectId);
    addTimeWhere('c', where);
    if (hasRepo) {
      where.push(`c.repo_id IN (${inPlaceholders(repoIds)})`);
      params.push(...repoIds);
    }
    parts.push(
      `SELECT c.id AS id, 'commit' AS kind, c.time AS time,
              json_object('hash', c.hash, 'message', c.message,
                          'description', c.description, 'repo', r.path,
                          'repoId', c.repo_id, 'extra', json(c.extra)) AS payload
         FROM project_commits pc
         JOIN commits c ON c.id = pc.commit_id
         JOIN repos r   ON r.id = c.repo_id
        WHERE ${where.join(' AND ')}`,
    );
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

export function flattenEventRow(row) {
  const payload = typeof row.payload === 'string' ? JSON.parse(row.payload) : (row.payload ?? {});
  return { id: row.id, kind: row.kind, time: row.time, ...payload };
}
