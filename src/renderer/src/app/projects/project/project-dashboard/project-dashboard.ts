import { Component, computed, inject } from '@angular/core';
import { Store } from '@ngrx/store';

import {
  dashboardFeature,
  selectThisWeekSummary,
  selectWeeklyHoursBuckets,
} from './project-dashboard.reducer';
import { projectFeature } from '../project.reducer';
import { PeriodSummaryCard } from '../../../shared/period-summary-card/period-summary-card';
import { WeeklyHoursChart } from './weekly-hours-chart/weekly-hours-chart';
import { ActivityHeatMap } from './activity-heatmap/activity-heatmap';
import { ProjectBreadcrumb } from '../../../shared/project-breadcrumb/project-breadcrumb';
import { revenueFromSeconds } from '../../../shared/format-revenue';
import type { PeriodSlice } from '../../../shared/activity-summary';

@Component({
  selector: 'app-project-dashboard',
  standalone: true,
  imports: [PeriodSummaryCard, WeeklyHoursChart, ActivityHeatMap, ProjectBreadcrumb],
  templateUrl: './project-dashboard.html',
})
export class ProjectDashboard {
  private store = inject(Store);

  thisMonth = this.store.selectSignal(dashboardFeature.selectThisMonth);
  thisWeek = this.store.selectSignal(selectThisWeekSummary);
  lifetime = this.store.selectSignal(dashboardFeature.selectLifetime);

  weeklyHoursBuckets = this.store.selectSignal(selectWeeklyHoursBuckets);
  thisWeekSlice = this.store.selectSignal(dashboardFeature.selectThisWeek);

  private hourlyRateCents = this.store.selectSignal(projectFeature.selectHourlyRateCents);
  currencyCode = this.store.selectSignal(projectFeature.selectCurrencyCode);

  thisMonthRevenue = computed<number | null>(() => this.revenueOf(this.thisMonth()));
  thisWeekRevenue = computed<number | null>(() => this.revenueOf(this.thisWeek()));
  lifetimeRevenue = computed<number | null>(() => this.revenueOf(this.lifetime()));

  private revenueOf(slice: PeriodSlice): number | null {
    if (slice.totalSeconds === null) return null;
    return revenueFromSeconds(slice.totalSeconds, this.hourlyRateCents() ?? 0);
  }
}
