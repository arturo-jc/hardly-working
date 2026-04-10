import Fastify from 'fastify';
import cors from '@fastify/cors';

import { watcherPlugin } from './plugins/watcher.plugin.js';
import { logsPlugin } from './plugins/logs.plugin.js';
import { gitPlugin } from './plugins/git.plugin.js';
import { browserPlugin } from './plugins/browser.plugin.js';
import { estimatePlugin } from './plugins/estimate.plugin.js';

const app = Fastify({ logger: true });

await app.register(cors, { origin: true });

await app.register(watcherPlugin);
await app.register(logsPlugin);
await app.register(gitPlugin);
await app.register(browserPlugin);
await app.register(estimatePlugin);

app.get('/api/health', async () => ({ status: 'ok' }));

const port = Number(process.env.PORT ?? 3001);
const host = process.env.HOST ?? '127.0.0.1';

try {
  await app.listen({ port, host });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
