import type { Logger } from '../../shared/logger';

export interface SyncTriggerOptions {
  name: string;
  debounceMs: number;
  onSync: (sourceId: number) => Promise<void>;
  logger?: Logger | null;
}

export class SyncTrigger {
  private readonly timers = new Map<number, NodeJS.Timeout>();
  private readonly running = new Map<number, Promise<void>>();
  private readonly pending = new Set<number>();

  constructor(private readonly opts: SyncTriggerOptions) {}

  schedule(id: number): void {
    const existing = this.timers.get(id);
    if (existing) clearTimeout(existing);
    const t = setTimeout(() => {
      this.timers.delete(id);
      void this.runNow(id);
    }, this.opts.debounceMs);
    this.timers.set(id, t);
  }

  runNow(id: number): Promise<void> {
    const existing = this.running.get(id);
    if (existing) {
      this.pending.add(id);
      return existing;
    }
    const p = (async () => {
      try {
        await this.opts.onSync(id);
      } catch (err) {
        this.opts.logger?.error(
          { err, sourceId: id },
          `${this.opts.name}: sync failed`,
        );
      } finally {
        this.running.delete(id);
        if (this.pending.delete(id)) {
          void this.runNow(id);
        }
      }
    })();
    this.running.set(id, p);
    return p;
  }

  reset(): void {
    for (const t of this.timers.values()) clearTimeout(t);
    this.timers.clear();
    this.pending.clear();
  }
}
