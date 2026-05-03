import { Component, inject } from '@angular/core';
import { Store } from '@ngrx/store';

import { dashboardFeature } from './project-dashboard.reducer';
import { PeriodSummaryCard } from './period-summary-card/period-summary-card';
import { projectFeature } from '../project.reducer';

@Component({
  selector: 'app-project-dashboard',
  standalone: true,
  imports: [PeriodSummaryCard],
  templateUrl: './project-dashboard.html',
})
export class ProjectDashboard {
  private store = inject(Store);

  thisMonth = this.store.selectSignal(dashboardFeature.selectThisMonth);
  thisWeek = this.store.selectSignal(dashboardFeature.selectThisWeek);
  lifetime = this.store.selectSignal(dashboardFeature.selectLifetime);

  hourlyRateCents = this.store.selectSignal(projectFeature.selectHourlyRateCents);
  currencyCode = this.store.selectSignal(projectFeature.selectCurrencyCode);
}
