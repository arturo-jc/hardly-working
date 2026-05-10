import { Component, computed, inject, input } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { Store } from '@ngrx/store';
import { TimelineModule } from 'primeng/timeline';

import { timelineDayFeature } from './timeline-day.reducer';
import { kindMeta } from '../../../../shared/event-kind-options';
import { formatDurationCompact } from '../../../../shared/format-duration';
import type { ActivityPeriod } from '@shared/types/activity-period';
import type { EventKind, EventRow } from '@shared/types/event';
import { formatPeriodRange } from '../../../../shared/format-period';

type DayRow =
  | { rowKind: 'single'; event: EventRow }
  | { rowKind: 'bucket'; eventKind: EventKind; events: EventRow[] };

type DayPeriod = ActivityPeriod & { events: EventRow[]; rows: DayRow[] };

const bucketVerb: Record<EventKind, (count: number) => string> = {
  file_change: (n) => `modified ${n} files`,
  website_visit: (n) => `visited ${n} websites`,
  commit: (n) => `made ${n} commits`,
};

// Group events by (minute, kind). Buckets with a single member render as
// individual rows; multi-member buckets render as a count summary. Map
// insertion order is chronological because the resolver returns events
// in ascending time, so rows naturally come out in time order.
function coalesceEvents(events: EventRow[]): DayRow[] {
  const buckets = new Map<string, EventRow[]>();
  for (const e of events) {
    const key = `${e.time.slice(0, 16)}|${e.kind}`;
    const existing = buckets.get(key);
    if (existing) existing.push(e);
    else buckets.set(key, [e]);
  }
  const rows: DayRow[] = [];
  for (const group of buckets.values()) {
    if (group.length === 1) {
      rows.push({ rowKind: 'single', event: group[0] });
    } else {
      rows.push({ rowKind: 'bucket', eventKind: group[0].kind, events: group });
    }
  }
  return rows;
}

@Component({
  selector: 'app-timeline-day',
  standalone: true,
  imports: [CommonModule, TimelineModule, DatePipe],
  templateUrl: './timeline-day.html',
})
export class TimelineDay {
  private store = inject(Store);

  date = input.required<Date>();

  private allPeriods = this.store.selectSignal(
    timelineDayFeature.selectActivityPeriods,
  );
  loading = this.store.selectSignal(timelineDayFeature.selectLoading);
  error = this.store.selectSignal(timelineDayFeature.selectError);

  periods = computed<DayPeriod[]>(() =>
    this.allPeriods()
      .filter(
        (p): p is ActivityPeriod & { events: EventRow[] } =>
          Array.isArray(p.events),
      )
      .map((p) => {
        const events = p.events ?? [];
        return {
          ...p,
          events,
          range: formatPeriodRange(p),
          rows: coalesceEvents(events),
        };
      }),
  );

  iconFor(kind: EventKind): string {
    return kindMeta[kind].icon;
  }

  rowTime(row: DayRow): string {
    return row.rowKind === 'single' ? row.event.time : row.events[0].time;
  }

  bucketLabel(row: DayRow): string {
    return row.rowKind === 'bucket'
      ? bucketVerb[row.eventKind](row.events.length)
      : '';
  }

  formatDurationLabel(seconds: number): string {
    return formatDurationCompact(seconds);
  }
}
