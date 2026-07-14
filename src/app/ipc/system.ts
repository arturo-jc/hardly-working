import { isAbsolute } from 'node:path';
import { shell } from 'electron';

import { IPC } from '../../shared/ipc';
import { registerIpc } from './registry';

registerIpc(IPC.SYSTEM_OPEN_PATH, async (_event, path: string) => {
  if (typeof path !== 'string' || !isAbsolute(path)) {
    throw new Error('path must be absolute');
  }

  const error = await shell.openPath(path);
  if (error) throw new Error(error);
});
