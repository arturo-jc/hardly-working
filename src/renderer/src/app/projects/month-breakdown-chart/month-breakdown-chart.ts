import { Component, computed, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { UIChart } from 'primeng/chart';
import { SelectButtonModule } from 'primeng/selectbutton';
import { Skeleton } from 'primeng/skeleton';
import { $dt } from '@primeuix/themes';

import type { ProjectActivityTotal } from '@shared/types/activity-period';
import { formatHoursMinutes } from '../../shared/format-duration';
import { formatCurrency, revenueFromSeconds } from '../../shared/format-revenue';

type Mode = 'time' | 'revenue';

type Slice = {
  name: string;
  value: number;
  color: string;
  formatted: string;
};

// Categorical palette drawn from the theme's primitive ramps ($dt resolves
// concrete values Chart.js can paint — CSS vars wouldn't work on canvas).
// The resolved set is validated against the app surface (#09090b): lightness
// band, chroma floor, contrast, and adjacent-pair CVD separation (worst
// ΔE 16.2) all pass. Slot order is the CVD-safety mechanism: hues are
// assigned in project-id order and never cycled; projects beyond slot 8
// fold into a single muted "Other" slice.
const SERIES_TOKENS = [
  'blue.500',
  'emerald.600',
  'amber.600',
  'green.600',
  'violet.500',
  'red.500',
  'pink.500',
  'orange.600',
];
const OTHER_TOKEN = 'zinc.500';

@Component({
  selector: 'app-month-breakdown-chart',
  standalone: true,
  imports: [FormsModule, UIChart, SelectButtonModule, Skeleton],
  templateUrl: './month-breakdown-chart.html',
})
export class MonthBreakdownChart {
  totals = input.required<ProjectActivityTotal[]>();
  loading = input.required<boolean>();
  error = input.required<string | null>();

  modeOptions: { label: string; value: Mode }[] = [
    { label: 'Time', value: 'time' },
    { label: 'Revenue', value: 'revenue' },
  ];
  mode = signal<Mode>('time');

  private seriesColors = SERIES_TOKENS.map((token) => $dt(token).value as string);
  private otherColor = $dt(OTHER_TOKEN).value as string;

  title = computed<string>(() =>
    this.mode() === 'time' ? 'Hours This Month' : 'Monthly Revenue',
  );

  total = computed<string>(() => {
    const totals = this.totals();
    if (this.mode() === 'time') {
      return formatHoursMinutes(totals.reduce((acc, t) => acc + t.totalSeconds, 0));
    }
    const amount = totals.reduce((acc, t) => acc + revenueOf(t), 0);
    const billed = totals.find((t) => t.hourlyRateCents !== null);
    return formatCurrency(amount, billed?.currencyCode ?? totals[0]?.currencyCode ?? 'USD');
  });

  private slices = computed<Slice[]>(() => {
    const mode = this.mode();
    const totals = this.totals();
    const head = totals.slice(0, this.seriesColors.length);
    const rest = totals.slice(this.seriesColors.length);

    const entries = head.map((t, i) => ({
      name: t.name,
      seconds: t.totalSeconds,
      revenue: revenueOf(t),
      currencyCode: t.currencyCode,
      color: this.seriesColors[i],
    }));
    if (rest.length > 0) {
      entries.push({
        name: 'Other',
        seconds: rest.reduce((acc, t) => acc + t.totalSeconds, 0),
        revenue: rest.reduce((acc, t) => acc + revenueOf(t), 0),
        currencyCode: rest[0].currencyCode,
        color: this.otherColor,
      });
    }
    return entries.map((e) => ({
      name: e.name,
      color: e.color,
      value: mode === 'time' ? e.seconds / 3600 : e.revenue,
      formatted:
        mode === 'time'
          ? formatHoursMinutes(e.seconds)
          : formatCurrency(e.revenue, e.currencyCode),
    }));
  });

  data = computed(() => {
    const slices = this.slices();
    return {
      // Formatted values ride along in the legend so both modes read at
      // a glance without hovering.
      labels: slices.map((s) => `${s.name} (${s.formatted})`),
      datasets: [
        {
          data: slices.map((s) => s.value),
          backgroundColor: slices.map((s) => s.color),
          borderColor: cssVar('--p-surface-950'),
          borderWidth: 2,
        },
      ],
    };
  });

  options = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        position: 'bottom' as const,
        labels: { color: cssVar('--p-text-muted-color') },
      },
      tooltip: {
        callbacks: {
          // The default pie tooltip titles with the legend label, which now
          // carries the formatted value — title with the bare project name
          // instead so the amount below isn't repeated.
          title: (items: { dataIndex: number }[]) =>
            this.slices()[items[0]?.dataIndex]?.name ?? '',
          // Leading space stands in for the default `${label}: ` prefix we override.
          label: (ctx: { dataIndex: number }) =>
            ` ${this.slices()[ctx.dataIndex]?.formatted ?? ''}`,
        },
      },
    },
  };

  onModeChange(value: Mode | null) {
    if (!value) return;
    this.mode.set(value);
  }
}

function revenueOf(t: ProjectActivityTotal): number {
  if (t.hourlyRateCents === null) return 0;
  return revenueFromSeconds(t.totalSeconds, t.hourlyRateCents);
}

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}
