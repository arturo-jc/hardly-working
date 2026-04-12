import Fastify from 'fastify';
import cors from '@fastify/cors';

import { db } from './db.js';
import { browserWatcherPlugin } from './plugins/browser-watcher.plugin.js';
import { fileWatcherPlugin } from './plugins/file-watcher.plugin.js';
import { gitWatcherPlugin } from './plugins/git-watcher.plugin.js';
import { projectsPlugin } from './plugins/projects.plugin.js';

const app = Fastify({ logger: true });

await app.register(cors, {
  origin: true,
  methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
});

await app.register(projectsPlugin);
await app.register(fileWatcherPlugin);
await app.register(gitWatcherPlugin);
await app.register(browserWatcherPlugin);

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
