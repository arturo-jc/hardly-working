// Electron-free half of the IPC registry. app/ipc/registry.ts#registerIpc
// records every handler here as it binds ipcMain.handle, so non-Electron
// surfaces (the HTTP diagnostics bridge) can resolve the exact same handlers
// without importing 'electron'.

export type IpcHandler = (event: undefined, ...args: unknown[]) => unknown;

type Registration = {
  handler: IpcHandler;
  diagnosticsHttp: boolean;
};

export type RegisterIpcOptions = {
  diagnosticsHttp?: boolean;
};

const registrations = new Map<string, Registration>();

export function registerIpcHandler(
  channel: string,
  handler: IpcHandler,
  options: RegisterIpcOptions = {},
): void {
  if (registrations.has(channel)) {
    throw new Error(`IPC channel already registered: ${channel}`);
  }
  registrations.set(channel, {
    handler,
    diagnosticsHttp: options.diagnosticsHttp ?? false,
  });
}

export function invokeDiagnosticsIpc(
  channel: string,
  args: unknown[],
): unknown {
  const registration = registrations.get(channel);
  if (!registration?.diagnosticsHttp) {
    throw new Error(`unknown diagnostics IPC channel: ${channel}`);
  }
  return registration.handler(undefined, ...args);
}

export function listDiagnosticsIpcChannels(): string[] {
  return [...registrations]
    .filter(([, registration]) => registration.diagnosticsHttp)
    .map(([channel]) => channel)
    .sort();
}
