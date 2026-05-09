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
import { FormsModule } from '@angular/forms';
import { Store } from '@ngrx/store';
import { MultiSelect } from 'primeng/multiselect';
import { Skeleton } from 'primeng/skeleton';
import CalHeatmap from 'cal-heatmap';
import { $dt } from '@primeuix/themes';

import { ActivityHeatmapActions } from './activity-heatmap.actions';
import {
  activityHeatmapFeature,
  selectDayTotals,
} from './activity-heatmap.reducer';
import { kindOptions } from '../../../../shared/event-kind-options';
import type { EventKind } from '@shared/types/event';

@Component({
  selector: 'app-activity-heatmap',
  standalone: true,
  imports: [FormsModule, MultiSelect, Skeleton],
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

  kindOptions = kindOptions;
  kinds = this.store.selectSignal(activityHeatmapFeature.selectKinds);
  loading = this.store.selectSignal(activityHeatmapFeature.selectLoading);
  error = this.store.selectSignal(activityHeatmapFeature.selectError);
  private dayTotals = this.store.selectSignal(selectDayTotals);

  // Trailing 12 months, anchored to first-of-month so the leftmost column
  // doesn't get visually cropped mid-month.
  private startDate = (() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth() - 11, 1);
  })();

  constructor() {
    effect(() => {
      const data = this.dayTotals();
      if (this.cal) this.cal.fill(data);
    });
  }

  ngAfterViewInit(): void {
    this.cal = new CalHeatmap();
    this.cal.paint({
      itemSelector: this.container.nativeElement,
      data: {
        source: this.dayTotals(),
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
          domain: [2, 5, 10],
        },
      },
    } as Parameters<CalHeatmap['paint']>[0]);
  }

  ngOnDestroy(): void {
    if (this.cal) {
      this.cal.destroy();
      this.cal = null;
    }
  }

  onKindsChange(kinds: EventKind[]): void {
    this.store.dispatch(ActivityHeatmapActions.kindsChanged({ kinds }));
  }
}
