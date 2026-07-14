import { Component, computed, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { Store } from '@ngrx/store';
import { UIChart } from 'primeng/chart';
import { Skeleton } from 'primeng/skeleton';
import { $dt } from '@primeuix/themes';
import type { ChartOptions } from 'chart.js';

import type { DailyBucket } from '../project-dashboard.reducer';
import { formatHoursMinutes } from '../../../../shared/format-duration';
import { selectCurrentProjectId } from '../../../../shared/selectors';

type ChartData = {
  labels: string[];
  datasets: {
    label: string;
    data: number[];
    backgroundColor: string;
    borderRadius: number;
  }[];
};

@Component({
  selector: 'app-weekly-hours-chart',
  standalone: true,
  imports: [UIChart, Skeleton],
  templateUrl: './weekly-hours-chart.html',
})
export class WeeklyHoursChart {
  private router = inject(Router);
  private store = inject(Store);
  private projectId = this.store.selectSignal(selectCurrentProjectId);

  buckets = input.required<DailyBucket[]>();
  loading = input.required<boolean>();
  error = input.required<string | null>();

  data = computed<ChartData>(() => ({
    labels: this.buckets().map((b) => b.dayLabel),
    datasets: [
      {
        label: 'Hours',
        data: this.buckets().map((b) => b.totalSeconds / 3600),
        backgroundColor: $dt('primary.400').value as string,
        borderRadius: 4,
      },
    ],
  }));

  options: ChartOptions<'bar'> = {
    responsive: true,
    maintainAspectRatio: false,
    onHover: (_event, elements, chart) => {
      chart.canvas.style.cursor = elements.length > 0 ? 'pointer' : 'default';
    },
    onClick: (_event, elements) => {
      const bucket = this.buckets()[elements[0]?.index];
      const projectId = this.projectId();
      if (!bucket || projectId === null) return;

      void this.router.navigate(['/projects', projectId, 'timeline'], {
        queryParams: { date: bucket.day },
      });
    },
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          // Leading space stands in for the default `${label}: ` prefix we override.
          label: (ctx) => ` ${formatHoursMinutes((ctx.parsed.y ?? 0) * 3600)}`,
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
