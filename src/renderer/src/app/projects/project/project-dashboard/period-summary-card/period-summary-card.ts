import { Component, computed, inject, input } from '@angular/core';
import { Store } from '@ngrx/store';

import type { DashboardPeriod } from '../project-dashboard.actions';
import type { PeriodSlice } from '../project-dashboard.reducer';
import { projectFeature } from '../../project.reducer';
import { formatHoursMinutes } from '../../../../shared/format-duration';
import { formatCurrency, revenueFromSeconds } from '../../../../shared/format-revenue';

const PERIOD_ADJECTIVE: Record<DashboardPeriod, string> = {
  thisWeek: 'Weekly',
  thisMonth: 'Monthly',
  lifetime: 'Lifetime',
};

@Component({
  selector: 'app-period-summary-card',
  standalone: true,
  templateUrl: './period-summary-card.html',
})
export class PeriodSummaryCard {
  private store = inject(Store);

  period = input.required<DashboardPeriod>();
  slice = input.required<PeriodSlice>();

  private hourlyRateCents = this.store.selectSignal(projectFeature.selectHourlyRateCents);
  private currencyCode = this.store.selectSignal(projectFeature.selectCurrencyCode);

  hasRate = computed<boolean>(() => this.hourlyRateCents() !== null);

  title = computed<string>(
    () => `${PERIOD_ADJECTIVE[this.period()]} ${this.hasRate() ? 'Revenue' : 'Hours'}`,
  );

  hours = computed<string>(() => {
    const s = this.slice();
    if (s.error !== null) return '—';
    if (s.totalSeconds === null) return '…';
    return formatHoursMinutes(s.totalSeconds);
  });

  revenue = computed<string>(() => {
    const rate = this.hourlyRateCents();
    if (rate === null) return '';
    const s = this.slice();
    if (s.error !== null) return '—';
    if (s.totalSeconds === null) return '…';
    return formatCurrency(
      revenueFromSeconds(s.totalSeconds, rate),
      this.currencyCode(),
    );
  });

  primary = computed<string>(() => (this.hasRate() ? this.revenue() : this.hours()));
}
