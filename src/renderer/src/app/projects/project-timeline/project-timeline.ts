import {
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Store } from '@ngrx/store';
import { getRouterSelectors } from '@ngrx/router-store';
import { FullCalendarModule } from '@fullcalendar/angular';
import type { CalendarOptions, DatesSetArg, EventInput } from '@fullcalendar/core';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin from '@fullcalendar/interaction';

import { ProjectsActions } from '../projects.actions';
import { projectsFeature } from '../projects.reducer';
import type { ActivityPeriod } from '@shared/ipc';

const { selectRouteParam } = getRouterSelectors();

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
  imports: [CommonModule, FullCalendarModule],
  templateUrl: './project-timeline.html',
  styleUrl: './project-timeline.scss',
})
export class ProjectTimeline {
  private store = inject(Store);

  private projectIdParam = this.store.selectSignal(selectRouteParam('projectId'));
  projectId = computed(() => Number(this.projectIdParam()));

  private periodsMap = this.store.selectSignal(projectsFeature.selectActivityPeriods);
  private loadingMap = this.store.selectSignal(
    projectsFeature.selectActivityPeriodsLoading,
  );
  private errorMap = this.store.selectSignal(projectsFeature.selectActivityPeriodsError);

  periods = computed<ActivityPeriod[]>(
    () => this.periodsMap()[this.projectId()] ?? [],
  );
  loading = computed(() => this.loadingMap()[this.projectId()] ?? false);
  error = computed(() => this.errorMap()[this.projectId()] ?? null);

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
    headerToolbar: {
      left: 'prev,next today',
      center: 'title',
      right: 'timeGridWeek,timeGridDay',
    },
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
    const projectId = this.projectId();
    if (!projectId) return;
    this.store.dispatch(
      ProjectsActions.fetchActivityPeriodsTriggered({
        projectId,
        start: info.start.toISOString(),
        end: info.end.toISOString(),
      }),
    );
  }

  periodProps(arg: { event: { extendedProps: PeriodProps } }): PeriodProps {
    return arg.event.extendedProps;
  }

  formatDurationLabel(seconds: number): string {
    return formatDuration(seconds);
  }
}
