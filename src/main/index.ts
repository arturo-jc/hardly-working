import { app, BrowserWindow, shell } from 'electron';
import { join } from 'node:path';

import { sqlite } from '../core/db/client';
import {
  startDiagnosticsServer,
  stopDiagnosticsServer,
} from './diagnostics/server';
import './ipc';
import { createLogger } from '../shared/logger';
import {
  initFileWatcher,
  startFileWatcher,
  stopFileWatcher,
} from './services/file-watcher.service';
import {
  initGitWatcher,
  startGitWatcher,
  stopGitWatcher,
} from './services/git-watcher.service';
import {
  initBrowserWatcher,
  startBrowserWatcher,
  stopBrowserWatcher,
} from './services/browser-watcher.service';
import { discoverBrowserProfiles } from './services/browser-profile-discovery.service';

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
  initFileWatcher(watcherLog);
  initGitWatcher(watcherLog);
  initBrowserWatcher(watcherLog);

  discoverBrowserProfiles(watcherLog);

  await startFileWatcher();
  await startGitWatcher();
  await startBrowserWatcher();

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
  await stopFileWatcher();
  await stopGitWatcher();
  await stopBrowserWatcher();
  sqlite.close();
});
