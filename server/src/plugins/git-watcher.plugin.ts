import type { FastifyPluginAsync } from 'fastify';

import {
  initGitWatcher,
  startGitWatcher,
  stopGitWatcher,
} from '../services/git-watcher.service.js';

export const gitWatcherPlugin: FastifyPluginAsync = async (app) => {
  initGitWatcher(app.log);
  await startGitWatcher();

  app.addHook('onClose', async () => {
    await stopGitWatcher();
  });
};
