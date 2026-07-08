#!/usr/bin/env node
import { Command } from 'commander';
import { readFile } from 'node:fs/promises';

import { createDiagnosticsDb, dbPath } from '../../diagnostics/db.mjs';

function printJson(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

function parseJsonOption(value, fallback) {
  if (value === undefined) return fallback;
  try {
    return JSON.parse(value);
  } catch (error) {
    throw new Error(`Invalid JSON option: ${error.message}`, { cause: error });
  }
}

async function readJsonOrFile(value, fallback) {
  if (value === undefined) return fallback;
  const trimmed = value.trim();
  const source =
    trimmed.startsWith('{') || trimmed.startsWith('[')
      ? trimmed
      : await readFile(trimmed, 'utf8');
  try {
    return JSON.parse(source);
  } catch (error) {
    throw new Error(`Invalid JSON: ${error.message}`, { cause: error });
  }
}

const program = new Command();

program.name('hw').description('Diagnostics CLI for hardly-working local data');

const db = program.command('db').description('Inspect the local activity database');

db.command('path')
  .description('Print the SQLite database path')
  .action(() => {
    printJson(dbPath());
  });

db.command('tables')
  .description('List user tables and columns')
  .action(async () => {
    printJson(await createDiagnosticsDb().schema());
  });

db.command('query <sql>')
  .description('Run SQL against the local DB; read-only statements are allowed by default')
  .option('-p, --params <json>', 'JSON array or object of SQL parameters')
  .option('--write', 'Allow non-read SQL')
  .action(async (sql, options) => {
    const write = !!options.write;
    const args = parseJsonOption(options.params, undefined);
    printJson(await createDiagnosticsDb({ write }).query(sql, args, write));
  });

db.command('counts')
  .description('Count rows in all user tables')
  .action(async () => {
    printJson(await createDiagnosticsDb().counts());
  });

db.command('project <projectId>')
  .description('Show a project snapshot with linked sources and event counts')
  .action(async (projectId) => {
    printJson(await createDiagnosticsDb().projectSnapshot(Number(projectId)));
  });

db.command('events <projectId>')
  .description('Show attributed project events')
  .option('-f, --filters <json-or-file>', 'JSON object or path to JSON filters')
  .option('--kinds <list>', 'Comma-separated event kinds')
  .option('--start <iso>', 'Inclusive start timestamp')
  .option('--end <iso>', 'Inclusive end timestamp')
  .option('--page <n>', 'Page number', '1')
  .option('--page-size <n>', 'Page size', '50')
  .action(async (projectIdRaw, options) => {
    const projectId = Number(projectIdRaw);
    const filters = await readJsonOrFile(options.filters, {});
    if (options.kinds) filters.kinds = options.kinds.split(',').map((k) => k.trim());
    if (options.start) filters.start = options.start;
    if (options.end) filters.end = options.end;
    if (options.page) filters.page = Number(options.page);
    if (options.pageSize) filters.pageSize = Number(options.pageSize);

    printJson(await createDiagnosticsDb().projectEvents(projectId, filters));
  });

db.command('integrity')
  .description('Run SQLite and app-level integrity checks')
  .action(async () => {
    printJson(await createDiagnosticsDb().integrity());
  });

program.parseAsync(process.argv).catch((error) => {
  fail(error instanceof Error ? error.message : String(error));
});
