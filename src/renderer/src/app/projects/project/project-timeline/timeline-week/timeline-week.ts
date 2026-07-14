import {
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Store } from '@ngrx/store';
import { FullCalendarComponent, FullCalendarModule } from '@fullcalendar/angular';
import type { CalendarOptions, EventInput } from '@fullcalendar/core';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin from '@fullcalendar/interaction';

import { timelineWeekFeature } from './timeline-week.reducer';
import { formatDurationCompact } from '../../../../shared/format-duration';
import type { ActivityPeriod } from '@shared/types/activity-period';
import { formatPeriodRange } from '../../../../shared/format-period';
import { activityPeriodStartForDay } from '../../../../shared/activity-period-selection';

type PeriodProps = {
  counts: ActivityPeriod['counts'];
  range: string;
  periodStart: string;
};

@Component({
  selector: 'app-timeline-week',
  standalone: true,
  imports: [CommonModule, FullCalendarModule],
  templateUrl: './timeline-week.html',
  styleUrl: './timeline-week.scss',
})
export class TimelineWeek {
  private store = inject(Store);
  private calendarCmp = viewChild<FullCalendarComponent>(FullCalendarComponent);

  date = input.required<Date>();
  periodSelected = output<string>();

  private periods = this.store.selectSignal(timelineWeekFeature.selectActivityPeriods);
  error = this.store.selectSignal(timelineWeekFeature.selectError);

  events = computed<EventInput[]>(() =>
    this.periods().map((p) => ({
      start: p.start,
      end: p.end,
      extendedProps: {
        counts: p.counts,
        range: formatPeriodRange(p),
        periodStart: p.start,
      } satisfies PeriodProps,
    })),
  );

  private calendarMounted = signal(false);

  // initialDate is intentionally omitted — the effect below calls gotoDate as
  // soon as the calendar mounts, so reading the required `date` input here
  // (before parent binding has set it) is unnecessary and would throw NG0950.
  calendarOptions = signal<CalendarOptions>({
    plugins: [timeGridPlugin, interactionPlugin],
    initialView: 'timeGridWeek',
    headerToolbar: false,
    firstDay: 1,
    nowIndicator: true,
    editable: false,
    selectable: false,
    allDaySlot: false,
    height: '100%',
    expandRows: true,
    slotDuration: '02:00:00',
    viewDidMount: () => this.calendarMounted.set(true),
    eventClick: (arg) =>
      this.periodSelected.emit(
        segmentStart(arg.el, (arg.event.extendedProps as PeriodProps).periodStart),
      ),
  });

  constructor() {
    effect(() => {
      const date = this.date();
      if (!this.calendarMounted()) return;
      this.calendarCmp()!.getApi().gotoDate(date);
    });
  }

  periodProps(arg: { event: { extendedProps: PeriodProps } }): PeriodProps {
    return arg.event.extendedProps;
  }

  formatDurationLabel(seconds: number): string {
    return formatDurationCompact(seconds);
  }
}

// A period crossing midnight renders one segment per day column. When the
// clicked segment is a continuation (its column's day starts after the
// period), emit that day's local midnight instead of the period start: the
// day view resolves the period with its start clamped to exactly that
// instant (truncatedLeft), so the emitted value still matches a section's
// data-start there.
function segmentStart(el: HTMLElement, periodStart: string): string {
  const colDate = el.closest('[data-date]')?.getAttribute('data-date');
  if (!colDate) return periodStart;
  const [y, m, d] = colDate.split('-').map(Number);
  return activityPeriodStartForDay(periodStart, new Date(y, m - 1, d));
}
