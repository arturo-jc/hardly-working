import type { EventKind, EventRow, FileChangeType } from "@shared/types/event";

export type ActivityRow =
  | { rowKind: "single"; event: EventRow }
  | {
      rowKind: "bucket";
      eventKind: EventKind;
      changeType?: FileChangeType;
      events: EventRow[];
    };

const changeVerb: Record<FileChangeType, string> = {
  create: "created",
  modify: "modified",
  delete: "deleted",
};

const bucketVerb: Record<EventKind, string> = {
  file_change: "changed",
  website_visit: "visited",
  commit: "made",
};

export function coalesceActivityEvents(events: EventRow[]): ActivityRow[] {
  const buckets = new Map<string, EventRow[]>();
  for (const event of events) {
    const changeType = event.kind === "file_change" ? event.changeType : "";
    const key = `${event.time.slice(0, 16)}|${event.kind}|${changeType}`;
    const existing = buckets.get(key);
    if (existing) existing.push(event);
    else buckets.set(key, [event]);
  }

  return [...buckets.values()].map((group) =>
    group.length === 1
      ? { rowKind: "single", event: group[0] }
      : {
          rowKind: "bucket",
          eventKind: group[0].kind,
          changeType:
            group[0].kind === "file_change" ? group[0].changeType : undefined,
          events: group,
        },
  );
}

export function activityRowTime(row: ActivityRow): string {
  return row.rowKind === "single" ? row.event.time : row.events[0].time;
}

export function activityBucketLabel(row: ActivityRow): string {
  if (row.rowKind !== "bucket") return "";
  return `${activityBucketVerb(row)} ${activityBucketObjectLabel(row)}`;
}

export function activityBucketVerb(row: ActivityRow): string {
  if (row.rowKind !== "bucket") return "";
  return row.eventKind === "file_change" && row.changeType
    ? changeVerb[row.changeType]
    : bucketVerb[row.eventKind];
}

export function activityBucketObjectLabel(row: ActivityRow): string {
  if (row.rowKind !== "bucket") return "";
  const noun =
    row.eventKind === "file_change"
      ? "file"
      : row.eventKind === "website_visit"
        ? "website"
        : "commit";
  return `${row.events.length} ${noun}${row.events.length === 1 ? "" : "s"}`;
}
