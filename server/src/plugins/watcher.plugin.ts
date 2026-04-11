import type { FastifyPluginAsync } from 'fastify';

import { initWatcherService, startWatcher, stopWatcher } from '../services/watcher.service.js';

export const watcherPlugin: FastifyPluginAsync = async (app) => {
  initWatcherService(app.log);
  await startWatcher();

  app.addHook('onClose', async () => {
    await stopWatcher();
  });
};
