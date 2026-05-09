import type { Logger } from '../../shared/logger';
import {
  getBrowserWatcherStatus,
  initBrowserWatcher,
  startBrowserWatcher,
  stopBrowserWatcher,
} from './browser/watcher';
import {
  getFileWatcherStatus,
  initFileWatcher,
  startFileWatcher,
  stopFileWatcher,
} from './file-watcher';
import {
  getGitWatcherStatus,
  initGitWatcher,
  startGitWatcher,
  stopGitWatcher,
} from './git/watcher';

export type WatcherStatus = {
  initialized: boolean;
  running: boolean;
  watching: string[];
};

export interface WatcherEntry {
  name: 'file' | 'git' | 'browser';
  init: (logger: Logger) => void;
  start: () => Promise<void>;
  stop: () => Promise<void>;
  getStatus: () => WatcherStatus;
}

export function getAllWatchers(): WatcherEntry[] {
  return [
    {
      name: 'file',
      init: initFileWatcher,
      start: startFileWatcher,
      stop: stopFileWatcher,
      getStatus: getFileWatcherStatus,
    },
    {
      name: 'git',
      init: initGitWatcher,
      start: startGitWatcher,
      stop: stopGitWatcher,
      getStatus: getGitWatcherStatus,
    },
    {
      name: 'browser',
      init: initBrowserWatcher,
      start: startBrowserWatcher,
      stop: stopBrowserWatcher,
      getStatus: getBrowserWatcherStatus,
    },
  ];
}
