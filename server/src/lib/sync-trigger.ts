import type { FastifyBaseLogger } from 'fastify';

export interface SyncTriggerOptions {
  /** Used in log messages so different watchers can share the helper. */
  name: string;
  /** Bursts of schedule(id) calls within this window collapse into one run. */
  debounceMs: number;
  /** The unit of work — sync one source by id. */
  onSync: (sourceId: number) => Promise<void>;
  logger?: FastifyBaseLogger | null;
}

/**
 * Per-source-id debouncing dispatcher with single-in-flight + coalesced
 * follow-up. The pattern we want for the git and browser watchers:
 *
 *   - schedule(id) waits `debounceMs`; subsequent schedule(id) calls reset
 *     the timer so a burst of filesystem signals collapses into one run.
 *   - while a sync for `id` is running, additional schedule/runNow calls
 *     mark the id as "dirty" and exactly one follow-up sync runs after the
 *     current one finishes. Multiple dirty marks still produce one follow-up.
 *   - syncs across different ids can run in parallel.
 *
 * The helper deliberately doesn't know what a "source" is or how to sync
 * one — that lives in the per-source service.
 */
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
          // Coalesced follow-up: changes that landed during the sync get one
          // (and only one) extra run, regardless of how many came in.
          void this.runNow(id);
        }
      }
    })();
    this.running.set(id, p);
    return p;
  }

  /**
   * Drop pending debounce timers and queued follow-ups. In-flight syncs are
   * left alone — call sites should await them separately if needed.
   */
  reset(): void {
    for (const t of this.timers.values()) clearTimeout(t);
    this.timers.clear();
    this.pending.clear();
  }
}
