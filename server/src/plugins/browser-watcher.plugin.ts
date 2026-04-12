import type { FastifyPluginAsync } from 'fastify';

import {
  initBrowserWatcher,
  startBrowserWatcher,
  stopBrowserWatcher,
} from '../services/browser-watcher.service.js';

export const browserWatcherPlugin: FastifyPluginAsync = async (app) => {
  initBrowserWatcher(app.log);
  await startBrowserWatcher();

  app.addHook('onClose', async () => {
    await stopBrowserWatcher();
  });
};
