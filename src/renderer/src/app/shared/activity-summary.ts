import type { ProjectActivityTotal } from '@shared/types/activity-period';

import { revenueFromSeconds } from './format-revenue';

export type SummaryPeriod = 'thisWeek' | 'thisMonth' | 'lifetime';

export type PeriodSlice = {
  totalSeconds: number | null;
  loading: boolean;
  error: string | null;
};

export type ActivityTotalsSummary = {
  totalSeconds: number;
  revenue: number;
  currencyCode: string;
};

export function summarizeActivityTotals(
  totals: ProjectActivityTotal[],
): ActivityTotalsSummary {
  const billed = totals.filter((total) => total.hourlyRateCents !== null);
  return {
    totalSeconds: totals.reduce((sum, total) => sum + total.totalSeconds, 0),
    revenue: billed.reduce(
      (sum, total) =>
        sum + revenueFromSeconds(total.totalSeconds, total.hourlyRateCents ?? 0),
      0,
    ),
    // Mixed currencies are currently out of scope. Keep the existing policy in
    // one place so every aggregate view chooses its display currency identically.
    currencyCode: billed[0]?.currencyCode ?? totals[0]?.currencyCode ?? 'USD',
  };
}
