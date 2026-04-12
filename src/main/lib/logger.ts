export type Logger = {
  info(msg: string): void;
  info(obj: object, msg: string): void;
  warn(msg: string): void;
  warn(obj: object, msg: string): void;
  error(msg: string): void;
  error(obj: object, msg: string): void;
};

export function createLogger(prefix: string): Logger {
  function log(
    method: 'log' | 'warn' | 'error',
    args: unknown[],
  ): void {
    if (
      args.length >= 2 &&
      typeof args[0] === 'object' &&
      args[0] !== null &&
      typeof args[1] === 'string'
    ) {
      console[method](`[${prefix}] ${args[1]}`, args[0]);
    } else {
      console[method](`[${prefix}] ${args[0]}`);
    }
  }

  return {
    info(...args: unknown[]) {
      log('log', args);
    },
    warn(...args: unknown[]) {
      log('warn', args);
    },
    error(...args: unknown[]) {
      log('error', args);
    },
  } as Logger;
}
