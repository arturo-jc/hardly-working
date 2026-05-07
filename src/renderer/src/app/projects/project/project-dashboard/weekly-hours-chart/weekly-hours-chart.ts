import { Component, computed, input } from '@angular/core';
import { UIChart } from 'primeng/chart';
import { Skeleton } from 'primeng/skeleton';

import type { DailyBucket } from '../project-dashboard.reducer';
import { formatHoursMinutes } from '../../../../shared/format-duration';

type ChartData = {
  labels: string[];
  datasets: {
    label: string;
    data: number[];
    backgroundColor: string;
    borderRadius: number;
  }[];
};

function readThemePrimaryColor(): string {
  return (
    getComputedStyle(document.documentElement)
      .getPropertyValue('--p-primary-color')
      .trim() || '#6366f1'
  );
}

@Component({
  selector: 'app-weekly-hours-chart',
  standalone: true,
  imports: [UIChart, Skeleton],
  templateUrl: './weekly-hours-chart.html',
})
export class WeeklyHoursChart {
  buckets = input.required<DailyBucket[]>();
  loading = input.required<boolean>();
  error = input.required<string | null>();

  data = computed<ChartData>(() => ({
    labels: this.buckets().map((b) => b.dayLabel),
    datasets: [
      {
        label: 'Hours',
        data: this.buckets().map((b) => b.totalSeconds / 3600),
        backgroundColor: readThemePrimaryColor(),
        borderRadius: 4,
      },
    ],
  }));

  options = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          // Leading space stands in for the default `${label}: ` prefix we override.
          label: (ctx: { parsed: { y: number } }) =>
            ` ${formatHoursMinutes(ctx.parsed.y * 3600)}`,
        },
      },
    },
    scales: {
      y: {
        beginAtZero: true,
        title: { display: true, text: 'Hours' },
      },
      x: { grid: { display: false } },
    },
  };
}
