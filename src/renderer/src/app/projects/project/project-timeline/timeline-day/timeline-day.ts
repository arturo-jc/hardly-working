import {
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChildren,
  type ElementRef,
} from '@angular/core';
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
  // Period handed in from the week view: activate it and scroll it into
  // view once its section has rendered.
  activePeriodStart = input<string | null>(null);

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

  activeStart = signal<string | null>(null);

  private sections = viewChildren<ElementRef<HTMLElement>>('periodSection');
  private intersecting = new Set<Element>();
  // While a click-initiated smooth scroll is in flight, the spy keeps
  // tracking intersections but must not steal the active range from the
  // clicked one as intermediate sections pass through the band.
  private spySuppressed = false;
  private consumedTarget: string | null = null;

  constructor() {
    effect((onCleanup) => {
      const sections = this.sections();
      this.intersecting.clear();
      if (sections.length === 0) return;
      // Active band: below the sticky page header (~80px) down to 45% of
      // the viewport — a section is "in the foreground" once it enters it.
      const observer = new IntersectionObserver(
        (entries) => this.onSpy(entries),
        { rootMargin: '-80px 0px -55% 0px' },
      );
      for (const s of sections) observer.observe(s.nativeElement);
      onCleanup(() => observer.disconnect());
    });

    effect(() => {
      const target = this.activePeriodStart();
      const sections = this.sections();
      if (!target || target === this.consumedTarget) return;
      // Exact start match is safe: both views clamp periods at day
      // boundaries, so the day-resolved period keeps the week period's
      // start. Requiring it also ignores stale sections from a previously
      // viewed day while the new day's fetch is still in flight.
      const el = sections.find(
        (s) => s.nativeElement.dataset['start'] === target,
      );
      if (!el) return;
      this.consumedTarget = target;
      this.activeStart.set(target);
      this.scrollTo(el.nativeElement);
    });
  }

  selectPeriod(start: string) {
    this.activeStart.set(start);
    const el = this.sections().find(
      (s) => s.nativeElement.dataset['start'] === start,
    );
    if (el) this.scrollTo(el.nativeElement);
  }

  private scrollTo(el: HTMLElement) {
    this.spySuppressed = true;
    const done = () => {
      this.spySuppressed = false;
      clearTimeout(timer);
      window.removeEventListener('scrollend', done, true);
    };
    // scrollend may never fire if the section is already in place.
    const timer = setTimeout(done, 1000);
    window.addEventListener('scrollend', done, true);
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  private onSpy(entries: IntersectionObserverEntry[]) {
    for (const entry of entries) {
      if (entry.isIntersecting) this.intersecting.add(entry.target);
      else this.intersecting.delete(entry.target);
    }
    if (this.spySuppressed) return;
    for (const ref of this.sections()) {
      if (this.intersecting.has(ref.nativeElement)) {
        const start = ref.nativeElement.dataset['start'];
        if (start) this.activeStart.set(start);
        return;
      }
    }
  }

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
