import { ipcMain, type IpcMainInvokeEvent } from 'electron';

type Handler<Args extends unknown[] = unknown[]> = (
  event: IpcMainInvokeEvent | undefined,
  ...args: Args
) => unknown;

type Registration = {
  handler: Handler;
  diagnosticsHttp: boolean;
};

type RegisterIpcOptions = {
  diagnosticsHttp?: boolean;
};

const registrations = new Map<string, Registration>();

export function registerIpc<Args extends unknown[]>(
  channel: string,
  handler: Handler<Args>,
  options: RegisterIpcOptions = {},
): void {
  if (registrations.has(channel)) {
    throw new Error(`IPC channel already registered: ${channel}`);
  }
  registrations.set(channel, {
    handler: handler as Handler,
    diagnosticsHttp: options.diagnosticsHttp ?? false,
  });
  ipcMain.handle(channel, handler);
}

export function invokeIpc(channel: string, args: unknown[]): unknown {
  const registration = registrations.get(channel);
  if (!registration) throw new Error(`unknown IPC channel: ${channel}`);
  return registration.handler(undefined, ...args);
}

export function listIpcChannels(): string[] {
  return [...registrations.keys()].sort();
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
