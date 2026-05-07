import { ipcMain, type IpcMainInvokeEvent } from 'electron';

type Handler = (event: IpcMainInvokeEvent | undefined, ...args: any[]) => unknown;

const handlers = new Map<string, Handler>();

export function registerIpc(channel: string, handler: Handler): void {
  if (handlers.has(channel)) {
    throw new Error(`IPC channel already registered: ${channel}`);
  }
  handlers.set(channel, handler);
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
