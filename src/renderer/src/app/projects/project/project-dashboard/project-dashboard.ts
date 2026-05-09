import { Component, inject } from '@angular/core';
import { Store } from '@ngrx/store';

import {
  dashboardFeature,
  selectThisWeekSummary,
  selectWeeklyHoursBuckets,
} from './project-dashboard.reducer';
import { PeriodSummaryCard } from './period-summary-card/period-summary-card';
import { WeeklyHoursChart } from './weekly-hours-chart/weekly-hours-chart';
import { ActivityHeatMap } from './activity-heatmap/activity-heatmap';
import { projectFeature } from '../project.reducer';

@Component({
  selector: 'app-project-dashboard',
  standalone: true,
  imports: [PeriodSummaryCard, WeeklyHoursChart, ActivityHeatMap],
  templateUrl: './project-dashboard.html',
})
export class ProjectDashboard {
  private store = inject(Store);

  thisMonth = this.store.selectSignal(dashboardFeature.selectThisMonth);
  thisWeek = this.store.selectSignal(selectThisWeekSummary);
  lifetime = this.store.selectSignal(dashboardFeature.selectLifetime);

  weeklyHoursBuckets = this.store.selectSignal(selectWeeklyHoursBuckets);
  thisWeekSlice = this.store.selectSignal(dashboardFeature.selectThisWeek);

  hourlyRateCents = this.store.selectSignal(projectFeature.selectHourlyRateCents);
  currencyCode = this.store.selectSignal(projectFeature.selectCurrencyCode);
}
