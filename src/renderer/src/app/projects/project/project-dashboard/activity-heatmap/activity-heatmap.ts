import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  ViewEncapsulation,
  effect,
  inject,
} from '@angular/core';
import { Store } from '@ngrx/store';
import { Skeleton } from 'primeng/skeleton';
import CalHeatmap from 'cal-heatmap';
import Tooltip from 'cal-heatmap/plugins/Tooltip';
import { $dt } from '@primeuix/themes';

import { formatHoursMinutes } from '../../../../shared/format-duration';
import { activityHeatmapFeature } from './activity-heatmap.reducer';

@Component({
  selector: 'app-activity-heatmap',
  standalone: true,
  imports: [Skeleton],
  templateUrl: './activity-heatmap.html',
  styleUrl: './activity-heatmap.css',
  // cal-heatmap injects SVG into the container at runtime; component-scoped
  // styles can't reach those nodes, so we drop encapsulation for this view.
  encapsulation: ViewEncapsulation.None,
})
export class ActivityHeatMap implements AfterViewInit, OnDestroy {
  private store = inject(Store);
  private cal: CalHeatmap | null = null;

  @ViewChild('cal', { static: true })
  private container!: ElementRef<HTMLDivElement>;

  loading = this.store.selectSignal(activityHeatmapFeature.selectLoading);
  error = this.store.selectSignal(activityHeatmapFeature.selectError);
  private totals = this.store.selectSignal(activityHeatmapFeature.selectTotals);

  // Trailing 12 months, anchored to first-of-month so the leftmost column
  // doesn't get visually cropped mid-month.
  private startDate = (() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth() - 11, 1);
  })();

  constructor() {
    effect(() => {
      const data = this.chartData();
      if (this.cal) this.cal.fill(data);
    });
  }

  ngAfterViewInit(): void {
    this.cal = new CalHeatmap();
    this.cal.paint(
      {
        itemSelector: this.container.nativeElement,
        data: {
          source: this.chartData(),
          type: 'json',
          x: 'date',
          y: 'value',
        },
        date: { start: this.startDate },
        range: 12,
        domain: {
          type: 'month',
          gutter: 4,
          label: { text: 'MMM', textAlign: 'start', position: 'top' },
        },
        subDomain: {
          type: 'ghDay',
          radius: 2,
          width: 11,
          height: 11,
          gutter: 2,
        },
        scale: {
          color: {
            type: 'threshold',
            // cal-heatmap pipes these into a D3 threshold scale, which needs
            // concrete colors — `var(--p-primary-*)` wouldn't resolve. `$dt`
            // reads the resolved value straight from the active preset.
            range: ['primary.900', 'primary.700', 'primary.500', 'primary.400']
              .map((token) => $dt(token).value as string),
            domain: [2 * 3600, 4 * 3600, 6 * 3600],
          },
        },
      },
      [
        [
          Tooltip,
          {
            text: (
              _timestamp: number,
              value: number | null | undefined,
              date: { format: (template: string) => string },
            ) => {
              const activity = value ?
                `${formatHoursMinutes(value)} worked` :
                'No activity';
              return `${date.format('ddd MMMM D')}<br>${activity}`;
            },
          },
        ],
      ] as Parameters<CalHeatmap['paint']>[1],
    );
  }

  ngOnDestroy(): void {
    if (this.cal) {
      this.cal.destroy();
      this.cal = null;
    }
  }

  private chartData(): { date: string; value: number }[] {
    return this.totals()
      .filter(({ totalSeconds }) => totalSeconds > 0)
      .map(({ day, totalSeconds }) => ({
        date: day,
        value: totalSeconds,
      }));
  }
}
