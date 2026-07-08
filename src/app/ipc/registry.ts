import { ipcMain, type IpcMainInvokeEvent } from 'electron';

type Handler<Args extends unknown[] = unknown[]> = (
  event: IpcMainInvokeEvent | undefined,
  ...args: Args
) => unknown;

const handlers = new Map<string, Handler>();

export function registerIpc<Args extends unknown[]>(
  channel: string,
  handler: Handler<Args>,
): void {
  if (handlers.has(channel)) {
    throw new Error(`IPC channel already registered: ${channel}`);
  }
  handlers.set(channel, handler as Handler);
  ipcMain.handle(channel, handler);
}

export function invokeIpc(channel: string, args: unknown[]): unknown {
  const handler = handlers.get(channel);
  if (!handler) throw new Error(`unknown IPC channel: ${channel}`);
  return handler(undefined, ...args);
}

export function listIpcChannels(): string[] {
  return [...handlers.keys()].sort();
}
