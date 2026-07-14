import { Component, computed, input } from '@angular/core';

import type { PeriodSlice, SummaryPeriod } from '../activity-summary';
import { formatHoursMinutes } from '../format-duration';
import { formatCurrency } from '../format-revenue';

const PERIOD_ADJECTIVE: Record<SummaryPeriod, string> = {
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
  period = input.required<SummaryPeriod>();
  slice = input.required<PeriodSlice>();
  // Revenue arrives precomputed (amount, not rate) so aggregate callers can
  // sum per-project revenues across differing rates. null = not yet known.
  revenueAmount = input.required<number | null>();
  currencyCode = input.required<string>();

  title = computed<string>(() => `${PERIOD_ADJECTIVE[this.period()]} Revenue`);

  hours = computed<string>(() => {
    const s = this.slice();
    if (s.error !== null) return '—';
    if (s.totalSeconds === null) return '…';
    return formatHoursMinutes(s.totalSeconds);
  });

  revenue = computed<string>(() => {
    if (this.slice().error !== null) return '—';
    const amount = this.revenueAmount();
    if (amount === null) return '…';
    return formatCurrency(amount, this.currencyCode());
  });
}
