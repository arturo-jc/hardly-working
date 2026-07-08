#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

import { createDiagnosticsDb, dbPath } from '../../diagnostics/db.mjs';

const DEFAULT_LIVE_TIMEOUT_MS = 10_000;

function jsonResult(value) {
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(value, null, 2),
      },
    ],
  };
}

function diagnosticsUrl() {
  const raw = process.env.HARDLY_WORKING_DIAGNOSTICS_URL;
  if (!raw) {
    throw new Error(
      'Live diagnostics API unavailable: set HARDLY_WORKING_DIAGNOSTICS_URL to the local HTTP diagnostics URL logged by the Electron app.',
    );
  }
  return raw.replace(/\/+$/, '');
}

async function httpJson(path, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), DEFAULT_LIVE_TIMEOUT_MS);
  const url = `${diagnosticsUrl()}${path}`;

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        ...(options.body ? { 'content-type': 'application/json' } : {}),
        ...(options.headers ?? {}),
      },
    });
    const text = await response.text();
    const body = text ? JSON.parse(text) : null;
    if (!response.ok) {
      throw new Error(
        `Live diagnostics API returned HTTP ${response.status}: ${
          body?.error ?? text ?? response.statusText
        }`,
      );
    }
    return body;
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new Error(`Live diagnostics API timed out calling ${url}`, { cause: error });
    }
    if (error instanceof Error) {
      throw new Error(`Live diagnostics API unavailable at ${url}: ${error.message}`, {
        cause: error,
      });
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function ipc(channel, args) {
  return httpJson(`/ipc/${encodeURIComponent(channel)}`, {
    method: 'POST',
    body: JSON.stringify({ args }),
  });
}

const filtersSchema = z.record(z.string(), z.unknown()).optional();

const server = new McpServer({
  name: 'hardly-working',
  version: '0.1.0',
});

server.registerTool(
  'db_path',
  {
    title: 'DB Path',
    description: 'Return the local SQLite database path used by CLI diagnostics.',
  },
  async () => jsonResult(dbPath()),
);

server.registerTool(
  'db_schema',
  {
    title: 'DB Schema',
    description: 'Return user tables, columns, and indexes from shared CLI diagnostics helpers.',
  },
  async () => jsonResult(await createDiagnosticsDb().schema()),
);

server.registerTool(
  'db_counts',
  {
    title: 'DB Counts',
    description: 'Return row counts for all user tables from shared CLI diagnostics helpers.',
  },
  async () => jsonResult(await createDiagnosticsDb().counts()),
);

server.registerTool(
  'db_query',
  {
    title: 'DB Query',
    description: 'Run read-only SQL through the shared CLI diagnostics query helper.',
    inputSchema: {
      sql: z.string().min(1),
      params: z.union([z.array(z.unknown()), z.record(z.string(), z.unknown())]).optional(),
    },
  },
  async ({ sql, params }) => jsonResult(await createDiagnosticsDb().query(sql, params)),
);

server.registerTool(
  'db_integrity',
  {
    title: 'DB Integrity',
    description: 'Run SQLite and app-level integrity checks from shared CLI diagnostics helpers.',
  },
  async () => jsonResult(await createDiagnosticsDb().integrity()),
);

server.registerTool(
  'project_snapshot',
  {
    title: 'Project Snapshot',
    description: 'Return the same project snapshot implementation used by the diagnostics CLI.',
    inputSchema: {
      projectId: z.number().int(),
    },
  },
  async ({ projectId }) =>
    jsonResult(await createDiagnosticsDb().projectSnapshot(projectId)),
);

server.registerTool(
  'project_events',
  {
    title: 'Project Events',
    description: 'Return attributed project events through the shared CLI diagnostics helper.',
    inputSchema: {
      projectId: z.number().int(),
      filters: filtersSchema,
    },
  },
  async ({ projectId, filters }) =>
    jsonResult(await createDiagnosticsDb().projectEvents(projectId, filters ?? {})),
);

server.registerTool(
  'live_health',
  {
    title: 'Live Health',
    description: 'Call GET /health on the local HTTP diagnostics API.',
  },
  async () => jsonResult(await httpJson('/health')),
);

server.registerTool(
  'live_projects_list',
  {
    title: 'Live Projects List',
    description: 'Call the diagnostics HTTP IPC wrapper for projects:list.',
  },
  async () => jsonResult(await ipc('projects:list', [])),
);

server.registerTool(
  'live_project_get',
  {
    title: 'Live Project Get',
    description: 'Call the diagnostics HTTP IPC wrapper for projects:get.',
    inputSchema: {
      projectId: z.number().int(),
    },
  },
  async ({ projectId }) => jsonResult(await ipc('projects:get', [projectId])),
);

server.registerTool(
  'live_events_query',
  {
    title: 'Live Events Query',
    description: 'Call the diagnostics HTTP IPC wrapper for events:query.',
    inputSchema: {
      projectId: z.number().int(),
      filters: filtersSchema,
    },
  },
  async ({ projectId, filters }) =>
    jsonResult(await ipc('events:query', [projectId, filters ?? {}])),
);

server.registerTool(
  'live_activity_periods_resolve',
  {
    title: 'Live Activity Periods Resolve',
    description: 'Call the diagnostics HTTP IPC wrapper for activity-periods:resolve.',
    inputSchema: {
      projectId: z.number().int(),
      start: z.string().min(1),
      end: z.string().min(1),
    },
  },
  async ({ projectId, start, end }) =>
    jsonResult(await ipc('activity-periods:resolve', [projectId, start, end])),
);

server.registerTool(
  'live_activity_periods_total_duration',
  {
    title: 'Live Activity Periods Total Duration',
    description: 'Call the diagnostics HTTP IPC wrapper for activity-periods:total-duration.',
    inputSchema: {
      projectId: z.number().int(),
      start: z.string().nullable(),
      end: z.string().min(1),
    },
  },
  async ({ projectId, start, end }) =>
    jsonResult(await ipc('activity-periods:total-duration', [projectId, start, end])),
);

server.registerTool(
  'live_watcher_status',
  {
    title: 'Live Watcher Status',
    description: 'Call GET /debug/watcher/status on the local HTTP diagnostics API.',
  },
  async () => jsonResult(await httpJson('/debug/watcher/status')),
);

process.stdin.resume();
process.stdin.on('end', () => {
  setTimeout(() => process.exit(0), 500);
});
await server.connect(new StdioServerTransport());
setInterval(() => {}, 1 << 30);
