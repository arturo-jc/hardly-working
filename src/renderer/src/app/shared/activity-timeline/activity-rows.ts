import type { EventKind, EventRow } from "@shared/types/event";

export type ActivityRow =
  | { rowKind: "single"; event: EventRow }
  | { rowKind: "bucket"; eventKind: EventKind; events: EventRow[] };

const bucketVerb: Record<EventKind, (count: number) => string> = {
  file_change: (n) => `modified ${n} files`,
  website_visit: (n) => `visited ${n} websites`,
  commit: (n) => `made ${n} commits`,
};

export function coalesceActivityEvents(events: EventRow[]): ActivityRow[] {
  const buckets = new Map<string, EventRow[]>();
  for (const event of events) {
    const key = `${event.time.slice(0, 16)}|${event.kind}`;
    const existing = buckets.get(key);
    if (existing) existing.push(event);
    else buckets.set(key, [event]);
  }

  return [...buckets.values()].map((group) =>
    group.length === 1
      ? { rowKind: "single", event: group[0] }
      : { rowKind: "bucket", eventKind: group[0].kind, events: group },
  );
}

export function activityRowTime(row: ActivityRow): string {
  return row.rowKind === "single" ? row.event.time : row.events[0].time;
}

export function activityBucketLabel(row: ActivityRow): string {
  return row.rowKind === "bucket"
    ? bucketVerb[row.eventKind](row.events.length)
    : "";
}
