import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  viewChildren,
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

// Must match the sticky offsets in the template (top-20 on the nav) and
// the sticky page header height: a period is "at the top" when its top
// edge sits this far below the scroll container's top.
const HEADER_OFFSET = 80;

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
  private host = inject(ElementRef<HTMLElement>);
  private injector = inject(Injector);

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
  // Trailing spacer that guarantees the last period's top can reach the
  // header line at maximum scroll, so every period is selectable by
  // scrolling. Sized so "last period top → content end" fills exactly one
  // viewport below the line; independent of the spacer's own height, so
  // remeasuring cannot feed back.
  bufferHeight = signal(0);

  private sections = viewChildren<ElementRef<HTMLElement>>('periodSection');
  // While a click-initiated smooth scroll is in flight, the spy must not
  // steal the active range from the clicked one as intermediate sections
  // pass under the header line.
  private spySuppressed = false;
  private consumedTarget: string | null = null;

  constructor() {
    effect((onCleanup) => {
      if (this.sections().length === 0) return;
      let frame = 0;
      const onScrollOrResize = () => {
        if (frame) return;
        frame = requestAnimationFrame(() => {
          frame = 0;
          if (!this.spySuppressed) this.resolveActive();
        });
      };
      // Scroll events don't bubble but do capture, so a window listener
      // sees the scroll container's scrolls without naming it.
      window.addEventListener('scroll', onScrollOrResize, {
        capture: true,
        passive: true,
      });
      window.addEventListener('resize', onScrollOrResize);
      onCleanup(() => {
        window.removeEventListener('scroll', onScrollOrResize, true);
        window.removeEventListener('resize', onScrollOrResize);
        if (frame) cancelAnimationFrame(frame);
      });
      this.resolveActive();
    });

    effect((onCleanup) => {
      const sections = this.sections();
      const container = this.scrollContainer();
      if (sections.length === 0 || !container) {
        this.bufferHeight.set(0);
        return;
      }
      const last = sections[sections.length - 1].nativeElement;
      const update = () =>
        this.bufferHeight.set(
          Math.max(
            0,
            Math.round(container.clientHeight - HEADER_OFFSET - last.offsetHeight),
          ),
        );
      update();
      const observer = new ResizeObserver(update);
      observer.observe(container);
      observer.observe(last);
      onCleanup(() => observer.disconnect());
    });

    effect(() => {
      const target = this.activePeriodStart();
      const sections = this.sections();
      if (!target || target === this.consumedTarget) return;
      // Exact start match is safe: the week view emits either the period's
      // true start (segment on its starting day) or the clicked day's local
      // midnight (continuation segment), and the day resolver reports
      // exactly those values — the true start when it falls inside the
      // window, the window start when clamped (truncatedLeft). Requiring it
      // also ignores stale sections from a previously viewed day while the
      // new day's fetch is still in flight.
      const found = sections.some(
        (s) => s.nativeElement.dataset['start'] === target,
      );
      if (!found) return;
      this.consumedTarget = target;
      // Don't scroll yet: the buffer effect (declared above, so it has
      // already run this flush) computed the spacer height, but the spacer
      // isn't in the DOM until the render completes. Scrolling now would
      // clamp at the pre-spacer scroll range and stop short of trailing
      // periods.
      afterNextRender(() => this.selectPeriod(target), {
        injector: this.injector,
      });
    });
  }

  selectPeriod(start: string) {
    this.activeStart.set(start);
    const sections = this.sections();
    const index = sections.findIndex(
      (s) => s.nativeElement.dataset['start'] === start,
    );
    if (index === -1) return;
    const container = this.scrollContainer();
    if (!container) return;
    const top = this.activationPositions(container, sections)[index];
    this.spySuppressed = true;
    const done = () => {
      this.spySuppressed = false;
      clearTimeout(timer);
      window.removeEventListener('scrollend', done, true);
    };
    // scrollend never fires if the container is already at the target.
    const timer = setTimeout(done, 1000);
    window.addEventListener('scrollend', done, true);
    container.scrollTo({ top, behavior: 'smooth' });
  }

  // The spy and click-scroll share one deterministic mapping: each period
  // owns the scroll range starting at its activation position, and clicking
  // a period scrolls exactly there. Whatever the spy would pick at that
  // offset is by construction the clicked period, so the two never disagree.
  private resolveActive() {
    const container = this.scrollContainer();
    const sections = this.sections();
    if (!container || sections.length === 0) return;
    const positions = this.activationPositions(container, sections);
    const scrollTop = container.scrollTop + 1; // tolerate fractional scrollTop
    let index = 0;
    while (index + 1 < positions.length && positions[index + 1] <= scrollTop) {
      index += 1;
    }
    const start = sections[index].nativeElement.dataset['start'];
    if (start) this.activeStart.set(start);
  }

  // scrollTop at which each period becomes active: its top at the header
  // line. The trailing buffer guarantees every position — including the
  // last period's — lies within the scrollable range.
  private activationPositions(
    container: HTMLElement,
    sections: readonly ElementRef<HTMLElement>[],
  ): number[] {
    const containerTop = container.getBoundingClientRect().top;
    return sections.map((s) =>
      Math.max(
        0,
        s.nativeElement.getBoundingClientRect().top -
          containerTop +
          container.scrollTop -
          HEADER_OFFSET,
      ),
    );
  }

  private scrollContainer(): HTMLElement | null {
    let el = this.host.nativeElement.parentElement;
    while (el) {
      const { overflowY } = getComputedStyle(el);
      if (overflowY === 'auto' || overflowY === 'scroll') return el;
      el = el.parentElement;
    }
    return null;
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
