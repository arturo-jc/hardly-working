import { Component, computed, input } from '@angular/core';

import type { PeriodSlice } from '../project-dashboard.reducer';

@Component({
  selector: 'app-period-summary-card',
  standalone: true,
  templateUrl: './period-summary-card.html',
})
export class PeriodSummaryCard {
  label = input.required<string>();
  slice = input.required<PeriodSlice>();
  hourlyRateCents = input.required<number | null>();
  currencyCode = input.required<string>();

  time = computed<string>(() => {
    const s = this.slice();
    if (s.error !== null) return '—';
    if (s.totalSeconds === null) return '…';
    const totalMinutes = Math.floor(s.totalSeconds / 60);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return `${hours}h ${minutes}m`;
  });

  revenue = computed<string>(() => {
    const rate = this.hourlyRateCents();
    if (rate === null) return '—';
    const s = this.slice();
    if (s.error !== null) return '—';
    if (s.totalSeconds === null) return '…';
    const dollars = (s.totalSeconds / 3600) * (rate / 100);
    return dollars.toLocaleString(undefined, {
      style: 'currency',
      currency: this.currencyCode(),
    });
  });
}
