import {
  Component,
  computed,
  effect,
  inject,
  input,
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

type PeriodProps = {
  counts: ActivityPeriod['counts'];
  truncatedLeft: boolean;
  truncatedRight: boolean;
  durationSeconds: number;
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

  private periods = this.store.selectSignal(timelineWeekFeature.selectActivityPeriods);
  error = this.store.selectSignal(timelineWeekFeature.selectError);

  events = computed<EventInput[]>(() =>
    this.periods().map((p) => ({
      start: p.start,
      end: p.end,
      extendedProps: {
        counts: p.counts,
        truncatedLeft: p.truncatedLeft,
        truncatedRight: p.truncatedRight,
        durationSeconds: p.durationSeconds,
      } satisfies PeriodProps,
    })),
  );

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
  });

  constructor() {
    // FullCalendar creates its inner Calendar instance in its own
    // ngAfterViewInit, so getApi() returns null on the first effect run
    // even when the viewChild signal already resolves the wrapper component.
    // Defer to the next tick so the calendar is guaranteed to be mounted.
    effect(() => {
      const date = this.date();
      setTimeout(() => {
        this.calendarCmp()?.getApi()?.gotoDate(date);
      }, 0);
    });
  }

  periodProps(arg: { event: { extendedProps: PeriodProps } }): PeriodProps {
    return arg.event.extendedProps;
  }

  formatDurationLabel(seconds: number): string {
    return formatDurationCompact(seconds);
  }
}
