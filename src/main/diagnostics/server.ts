import { existsSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { DB_PATH } from '../../shared/app-paths.mjs';
import { invokeIpc, listIpcChannels } from '../ipc/registry';
import { createLogger } from '../../shared/logger';
import { getBrowserWatcherStatus } from '../services/browser-watcher.service';
import { getFileWatcherStatus } from '../services/file-watcher.service';
import { getGitWatcherStatus } from '../services/git-watcher.service';

const HOST = '127.0.0.1';
const DEFAULT_PORT = 0;
const MAX_BODY_BYTES = 1024 * 1024;
const REQUEST_TIMEOUT_MS = 30_000;

const log = createLogger('diagnostics');

let server: Server | null = null;

class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let body = '';
    let settled = false;
    const settle = (fn: () => void) => {
      if (settled) return;
      settled = true;
      fn();
    };
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      if (settled) return;
      body += chunk;
      if (Buffer.byteLength(body) > MAX_BODY_BYTES) {
        settle(() => reject(new HttpError(413, 'Request body too large')));
        req.destroy();
      }
    });
    req.on('end', () => {
      settle(() => {
        if (!body.trim()) {
          resolve({});
          return;
        }
        try {
          resolve(JSON.parse(body));
        } catch {
          reject(new HttpError(400, 'Invalid JSON body'));
        }
      });
    });
    req.on('error', (error) => settle(() => reject(error)));
  });
}

function requireObject(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpError(400, 'Expected a JSON object body');
  }
  return value as Record<string, unknown>;
}

async function diagnosticsDb() {
  const moduleUrl = pathToFileURL(join(process.cwd(), 'src/diagnostics/db.mjs')).href;
  const { createDiagnosticsDb } = await import(/* @vite-ignore */ moduleUrl);
  return createDiagnosticsDb();
}

async function runDbQuery(body: Record<string, unknown>): Promise<unknown> {
  const sql = body['sql'];
  if (typeof sql !== 'string' || sql.length === 0) {
    throw new HttpError(400, 'sql must be a non-empty string');
  }
  const params = body['params'];
  if (params !== undefined && !Array.isArray(params)) {
    throw new HttpError(400, 'params must be an array');
  }
  const args = (params ?? []) as unknown[];
  const write = body['write'] === true;
  const moduleUrl = pathToFileURL(join(process.cwd(), 'src/diagnostics/db.mjs')).href;
  const { createDiagnosticsDb } = await import(/* @vite-ignore */ moduleUrl);
  return createDiagnosticsDb({ write }).query(sql, args, write);
}

async function dispatchIpc(channel: string, req: IncomingMessage): Promise<unknown> {
  const body = requireObject(await readJsonBody(req));
  const args = body['args'] ?? [];
  if (!Array.isArray(args)) throw new HttpError(400, 'args must be an array');
  try {
    return await invokeIpc(channel, args);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'IPC handler failed';
    if (message.startsWith('unknown IPC channel')) throw new HttpError(404, message);
    throw new HttpError(400, message);
  }
}

async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const method = req.method ?? 'GET';
  const url = new URL(req.url ?? '/', `http://${HOST}`);
  const pathname = url.pathname;

  if (method === 'GET' && pathname === '/health') {
    sendJson(res, 200, { ok: true, app: 'hardly-working' });
    return;
  }

  if (method === 'GET' && pathname === '/debug/db-path') {
    sendJson(res, 200, { path: DB_PATH, exists: existsSync(DB_PATH) });
    return;
  }

  if (method === 'GET' && pathname === '/debug/db/counts') {
    sendJson(res, 200, await (await diagnosticsDb()).counts());
    return;
  }

  if (method === 'GET' && pathname === '/debug/db/schema') {
    sendJson(res, 200, await (await diagnosticsDb()).schema());
    return;
  }

  if (method === 'GET' && pathname === '/debug/db/integrity') {
    sendJson(res, 200, await (await diagnosticsDb()).integrity());
    return;
  }

  if (method === 'POST' && pathname === '/debug/db/query') {
    sendJson(res, 200, await runDbQuery(requireObject(await readJsonBody(req))));
    return;
  }

  if (method === 'GET' && pathname === '/debug/watcher/status') {
    sendJson(res, 200, {
      file: getFileWatcherStatus(),
      git: getGitWatcherStatus(),
      browser: getBrowserWatcherStatus(),
    });
    return;
  }

  if (method === 'GET' && pathname === '/ipc') {
    sendJson(res, 200, { channels: listIpcChannels() });
    return;
  }

  const ipcMatch = pathname.match(/^\/ipc\/([^/]+)$/);
  if (method === 'POST' && ipcMatch) {
    sendJson(res, 200, await dispatchIpc(decodeURIComponent(ipcMatch[1]!), req));
    return;
  }

  throw new HttpError(404, 'not found');
}

export function startDiagnosticsServer(): Server | null {
  if (server) return server;

  const port = Number.parseInt(
    process.env['HARDLY_WORKING_DIAGNOSTICS_HTTP_PORT'] ?? String(DEFAULT_PORT),
    10,
  );

  server = createServer((req, res) => {
    handleRequest(req, res).catch((error: unknown) => {
      const status = error instanceof HttpError ? error.status : 500;
      const message = error instanceof Error ? error.message : 'Internal server error';
      sendJson(res, status, { error: message });
    });
  });

  server.requestTimeout = REQUEST_TIMEOUT_MS;
  server.listen(Number.isFinite(port) ? port : DEFAULT_PORT, HOST, () => {
    const address = server?.address();
    if (address && typeof address === 'object') {
      log.info(`diagnostics HTTP server listening at http://${HOST}:${address.port}`);
    }
  });

  return server;
}

export function stopDiagnosticsServer(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!server) {
      resolve();
      return;
    }
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }
      server = null;
      resolve();
    });
  });
}
