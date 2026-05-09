import { IPC } from '../../shared/ipc';
import {
  discoverBrowserProfiles,
  listBrowserProfiles,
} from '../../core/ingest/browser/discovery';
import { registerIpc } from './registry';

registerIpc(IPC.BROWSER_PROFILES_LIST, () => {
  return { browserProfiles: listBrowserProfiles() };
});

registerIpc(IPC.BROWSER_PROFILES_DISCOVER, () => {
  discoverBrowserProfiles();
  return { browserProfiles: listBrowserProfiles() };
});
