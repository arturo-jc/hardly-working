import type { FastifyPluginAsync } from 'fastify';

import {
  initFileWatcher,
  startFileWatcher,
  stopFileWatcher,
} from '../services/file-watcher.service.js';

export const fileWatcherPlugin: FastifyPluginAsync = async (app) => {
  initFileWatcher(app.log);
  await startFileWatcher();

  app.addHook('onClose', async () => {
    await stopFileWatcher();
  });
};
