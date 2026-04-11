import Fastify from 'fastify';
import cors from '@fastify/cors';

import { db } from './db.js';
import { watcherPlugin } from './plugins/watcher.plugin.js';
import { logsPlugin } from './plugins/logs.plugin.js';
import { gitPlugin } from './plugins/git.plugin.js';
import { browserPlugin } from './plugins/browser.plugin.js';
import { estimatePlugin } from './plugins/estimate.plugin.js';

const app = Fastify({ logger: true });

await app.register(cors, {
  origin: true,
  methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
});

await app.register(watcherPlugin);
await app.register(logsPlugin);
await app.register(gitPlugin);
await app.register(browserPlugin);
await app.register(estimatePlugin);

app.addHook('onClose', async () => {
  // Checkpoint the WAL and release the file handle. Safe even on crash
  // (SQLite recovers on next open), but explicit close keeps the WAL tidy
  // and is friendlier on Windows file locks.
  db.close();
});

app.get('/api/health', async () => ({ status: 'ok' }));

// Make sure SIGINT / SIGTERM trigger Fastify's shutdown sequence (which runs
// our onClose hooks above). Without these handlers, Ctrl+C just kills the
// process and the hooks never fire.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    try {
      await app.close();
    } finally {
      process.exit(0);
    }
  });
}

const port = Number(process.env.PORT ?? 3001);
const host = process.env.HOST ?? '127.0.0.1';

try {
  await app.listen({ port, host });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
