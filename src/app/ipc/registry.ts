import { ipcMain, type IpcMainInvokeEvent } from 'electron';

import {
  registerIpcHandler,
  type IpcHandler,
  type RegisterIpcOptions,
} from '../../core/ipc/registry';

type Handler<Args extends unknown[] = unknown[]> = (
  event: IpcMainInvokeEvent | undefined,
  ...args: Args
) => unknown;

export function registerIpc<Args extends unknown[]>(
  channel: string,
  handler: Handler<Args>,
  options: RegisterIpcOptions = {},
): void {
  registerIpcHandler(channel, handler as IpcHandler, options);
  ipcMain.handle(channel, handler);
}
