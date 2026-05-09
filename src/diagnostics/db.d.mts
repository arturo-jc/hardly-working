export type DiagnosticsDb = {
  execute(sql: string, args?: unknown[] | Record<string, unknown>): Promise<Record<string, unknown>[]>;
  getOne(sql: string, args?: unknown[] | Record<string, unknown>): Promise<Record<string, unknown> | null>;
  tableNames(): Promise<string[]>;
  schema(): Promise<{ tables: unknown[] }>;
  counts(): Promise<{ counts: Record<string, number> }>;
  query(
    sql: string,
    params?: unknown[] | Record<string, unknown>,
    write?: boolean,
  ): Promise<{ rows: Record<string, unknown>[]; rowCount: number }>;
  projectSnapshot(projectId: number): Promise<unknown>;
  projectEvents(projectId: number, filters?: Record<string, unknown>): Promise<unknown>;
  integrity(): Promise<unknown>;
};

export function dbPath(): { path: string; exists: boolean };
export function firstSqlKeyword(sql: string): string | null;
export function assertReadonlySql(sql: string, write?: boolean): void;
export function createDiagnosticsDb(options?: { write?: boolean }): DiagnosticsDb;
