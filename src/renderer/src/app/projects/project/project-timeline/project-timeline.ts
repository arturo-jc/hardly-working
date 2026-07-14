import { Component, computed, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Store } from '@ngrx/store';
import { ButtonModule } from 'primeng/button';
import { ButtonGroupModule } from 'primeng/buttongroup';
import { SelectButtonModule } from 'primeng/selectbutton';

import { TimelineWeekActions } from './timeline-week/timeline-week.actions';
import { TimelineDayActions } from './timeline-day/timeline-day.actions';
import { TimelineWeek } from './timeline-week/timeline-week';
import { TimelineDay } from './timeline-day/timeline-day';
import { timelineWeekFeature } from './timeline-week/timeline-week.reducer';
import { timelineDayFeature } from './timeline-day/timeline-day.reducer';
import { projectFeature } from '../project.reducer';
import { ProjectBreadcrumb } from '../../../shared/project-breadcrumb/project-breadcrumb';
import { selectCurrentProjectId } from '../../../shared/selectors';
import { startOfLocalDay, startOfLocalWeek } from '../../../shared/local-date';
import { formatHoursMinutes } from '../../../shared/format-duration';
import { formatCurrency, revenueFromSeconds } from '../../../shared/format-revenue';

type ViewName = 'week' | 'day';

@Component({
  selector: 'app-project-timeline',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ButtonModule,
    ButtonGroupModule,
    SelectButtonModule,
    TimelineWeek,
    TimelineDay,
    ProjectBreadcrumb,
  ],
  templateUrl: './project-timeline.html',
  styleUrl: './project-timeline.scss',
})
export class ProjectTimeline {
  private store = inject(Store);
  private route = inject(ActivatedRoute);

  viewOptions: { label: string; value: ViewName }[] = [
    { label: 'Day', value: 'day' },
    { label: 'Week', value: 'week' },
  ];
  currentView = signal<ViewName>('day');
  currentDate = signal<Date>(parseLocalDate(this.route.snapshot.queryParamMap.get('date')));
  // Period picked in the week view, handed to the day view so it can
  // activate and scroll to it. Cleared on any manual navigation.
  selectedPeriodStart = signal<string | null>(
    parsePeriodStart(this.route.snapshot.queryParamMap.get('periodStart')),
  );

  title = computed(() => formatTitle(this.currentView(), this.currentDate()));

  private projectId = this.store.selectSignal(selectCurrentProjectId);
  private dayPeriods = this.store.selectSignal(timelineDayFeature.selectActivityPeriods);
  private weekPeriods = this.store.selectSignal(timelineWeekFeature.selectActivityPeriods);
  private hourlyRateCents = this.store.selectSignal(projectFeature.selectHourlyRateCents);
  private currencyCode = this.store.selectSignal(projectFeature.selectCurrencyCode);

  private totalSeconds = computed<number>(() => {
    const periods = this.currentView() === 'week' ? this.weekPeriods() : this.dayPeriods();
    return periods.reduce((acc, p) => acc + p.durationSeconds, 0);
  });

  totalHours = computed<string>(() => formatHoursMinutes(this.totalSeconds()));

  totalRevenue = computed<string>(() => {
    const rate = this.hourlyRateCents();
    if (rate === null) return '';
    return formatCurrency(
      revenueFromSeconds(this.totalSeconds(), rate),
      this.currencyCode(),
    );
  });

  constructor() {
    effect(() => {
      const projectId = this.projectId();
      if (projectId === null) return;
      const date = this.currentDate();
      if (this.currentView() === 'week') {
        const start = startOfLocalWeek(date);
        const end = addDays(start, 7);
        this.store.dispatch(
          TimelineWeekActions.fetchActivityPeriodsTriggered({
            projectId,
            start: start.toISOString(),
            end: end.toISOString(),
          }),
        );
      } else {
        const start = startOfLocalDay(date);
        const end = addDays(start, 1);
        this.store.dispatch(
          TimelineDayActions.fetchActivityPeriodsTriggered({
            projectId,
            start: start.toISOString(),
            end: end.toISOString(),
          }),
        );
      }
    });
  }

  prev() {
    const stride = this.currentView() === 'week' ? 7 : 1;
    this.selectedPeriodStart.set(null);
    this.currentDate.set(addDays(this.currentDate(), -stride));
  }

  next() {
    const stride = this.currentView() === 'week' ? 7 : 1;
    this.selectedPeriodStart.set(null);
    this.currentDate.set(addDays(this.currentDate(), stride));
  }

  today() {
    this.selectedPeriodStart.set(null);
    this.currentDate.set(new Date());
  }

  onViewChange(value: ViewName | null) {
    if (!value) return;
    this.selectedPeriodStart.set(null);
    this.currentView.set(value);
  }

  onPeriodSelected(start: string) {
    this.selectedPeriodStart.set(start);
    this.currentDate.set(new Date(start));
    this.currentView.set('day');
  }
}

function addDays(d: Date, days: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + days);
  return r;
}

function parseLocalDate(value: string | null): Date {
  const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return new Date();

  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const isValid = date.getFullYear() === Number(match[1])
    && date.getMonth() === Number(match[2]) - 1
    && date.getDate() === Number(match[3]);
  return isValid ? date : new Date();
}

function parsePeriodStart(value: string | null): string | null {
  return value !== null && Number.isFinite(Date.parse(value)) ? value : null;
}

function formatTitle(view: ViewName, date: Date): string {
  if (view === 'day') {
    return new Intl.DateTimeFormat('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    }).format(date);
  }
  const start = startOfLocalWeek(date);
  const end = addDays(start, 6);
  const fmtMonthDay = new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
  });
  const fmtMonthDayYear = new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
  if (start.getFullYear() !== end.getFullYear()) {
    return `${fmtMonthDayYear.format(start)} – ${fmtMonthDayYear.format(end)}`;
  }
  return `${fmtMonthDay.format(start)} – ${fmtMonthDay.format(end)}, ${end.getFullYear()}`;
}
