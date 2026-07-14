import { IPC } from '../../shared/ipc';
import {
  discoverBrowserProfiles,
  listBrowserProfiles,
} from '../../core/ingest/browser/discovery';
import { registerIpc } from './registry';

registerIpc(
  IPC.BROWSER_PROFILES_LIST,
  () => ({ browserProfiles: listBrowserProfiles() }),
  { diagnosticsHttp: true },
);

registerIpc(
  IPC.BROWSER_PROFILES_DISCOVER,
  () => {
    discoverBrowserProfiles();
    return { browserProfiles: listBrowserProfiles() };
  },
  { diagnosticsHttp: true },
);
