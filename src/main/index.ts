import { app, BrowserWindow, shell } from 'electron';
import { join } from 'node:path';

import { sqlite } from '../core/db/client';
import { discoverBrowserProfiles } from '../core/ingest/browser/discovery';
import { getAllWatchers } from '../core/ingest/registry';
import {
  startDiagnosticsServer,
  stopDiagnosticsServer,
} from './diagnostics/server';
import './ipc';
import { createLogger } from '../shared/logger';

const log = createLogger('main');

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
    },
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL']);
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'));
  }

  return win;
}

app.whenReady().then(async () => {
  const watcherLog = createLogger('watcher');
  const watchers = getAllWatchers();
  for (const w of watchers) w.init(watcherLog);

  discoverBrowserProfiles(watcherLog);

  for (const w of watchers) await w.start();

  log.info('watchers started');

  if (process.env['HARDLY_WORKING_DIAGNOSTICS_HTTP'] === '1') {
    startDiagnosticsServer();
  }

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', async () => {
  await stopDiagnosticsServer();
  for (const w of getAllWatchers()) await w.stop();
  sqlite.close();
});
