import {
  Component,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Store } from '@ngrx/store';
import { FullCalendarComponent, FullCalendarModule } from '@fullcalendar/angular';
import type { CalendarOptions, DatesSetArg, EventInput } from '@fullcalendar/core';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin from '@fullcalendar/interaction';
import { ButtonModule } from 'primeng/button';
import { ButtonGroupModule } from 'primeng/buttongroup';
import { SelectButtonModule } from 'primeng/selectbutton';

import { TimelineActions } from './project-timeline.actions';
import { timelineFeature } from './project-timeline.reducer';
import { selectCurrentProjectId } from '../../../shared/selectors';
import type { ActivityPeriod } from '@shared/types/activity-period';

type ViewName = 'timeGridWeek' | 'timeGridDay';

function formatDuration(totalSeconds: number): string {
  const minutes = Math.max(0, Math.round(totalSeconds / 60));
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

type PeriodProps = {
  counts: ActivityPeriod['counts'];
  truncatedLeft: boolean;
  truncatedRight: boolean;
  durationSeconds: number;
};

@Component({
  selector: 'app-project-timeline',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    FullCalendarModule,
    ButtonModule,
    ButtonGroupModule,
    SelectButtonModule,
  ],
  templateUrl: './project-timeline.html',
  styleUrl: './project-timeline.scss',
})
export class ProjectTimeline {
  private store = inject(Store);
  private calendarCmp = viewChild<FullCalendarComponent>(FullCalendarComponent);

  viewOptions: { label: string; value: ViewName }[] = [
    { label: 'Week', value: 'timeGridWeek' },
    { label: 'Day', value: 'timeGridDay' },
  ];
  currentView = signal<ViewName>('timeGridWeek');
  title = signal<string>('');

  private projectId = this.store.selectSignal(selectCurrentProjectId);

  periods = this.store.selectSignal(timelineFeature.selectActivityPeriods);
  loading = this.store.selectSignal(timelineFeature.selectLoading);
  error = this.store.selectSignal(timelineFeature.selectError);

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
    datesSet: (info: DatesSetArg) => this.onDatesSet(info),
    slotDuration: '02:00:00',
  });

  onDatesSet(info: DatesSetArg) {
    this.title.set(info.view.title);
    this.currentView.set(info.view.type as ViewName);
    const projectId = this.projectId();
    if (projectId === null) return;
    this.store.dispatch(
      TimelineActions.fetchActivityPeriodsTriggered({
        projectId,
        start: info.start.toISOString(),
        end: info.end.toISOString(),
      }),
    );
  }

  prev() {
    this.calendarCmp()?.getApi().prev();
  }

  next() {
    this.calendarCmp()?.getApi().next();
  }

  today() {
    this.calendarCmp()?.getApi().today();
  }

  onViewChange(value: ViewName | null) {
    if (!value) return;
    this.calendarCmp()?.getApi().changeView(value);
  }

  periodProps(arg: { event: { extendedProps: PeriodProps } }): PeriodProps {
    return arg.event.extendedProps;
  }

  formatDurationLabel(seconds: number): string {
    return formatDuration(seconds);
  }
}
