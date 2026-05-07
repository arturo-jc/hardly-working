// SQLite's `datetime('now')` default returns `YYYY-MM-DD HH:MM:SS` in UTC,
// not ISO-8601. Anything that compares against ISO timestamps (the activity
// period resolver, IPC payloads) needs to convert.
export function toIsoUtc(sqliteDatetime: string): string {
  return new Date(sqliteDatetime.replace(' ', 'T') + 'Z').toISOString();
}
