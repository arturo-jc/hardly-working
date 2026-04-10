import { Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Store } from '@ngrx/store';

import { EstimateActions } from './estimate.actions';
import { estimateFeature } from './estimate.reducer';

@Component({
  selector: 'app-estimate',
  standalone: true,
  imports: [ReactiveFormsModule],
  template: `
    <h2>Estimate</h2>
    <form [formGroup]="form" (ngSubmit)="estimate()">
      <p>
        Inactivity threshold (minutes):
        <input type="number" formControlName="threshold" min="1" />
      </p>
      <p>
        Start: <input type="datetime-local" formControlName="start" />
        End: <input type="datetime-local" formControlName="end" />
      </p>
      <button type="submit" [disabled]="loading()">Estimate</button>
    </form>

    @if (loading()) {
      <p>Computing...</p>
    }
    @if (error(); as e) {
      <p>Error: {{ e }}</p>
    }

    @if (result(); as r) {
      <h3>Summary</h3>
      <p>
        Threshold: {{ r.thresholdMinutes }} min |
        Total active: {{ r.totalActiveMinutes }} min ({{ r.totalActiveMs }} ms) |
        Periods: {{ r.periodCount }}
      </p>
      <h3>Activity periods</h3>
      @for (p of r.periods; track p.start) {
        <details>
          <summary>
            {{ p.start }} → {{ p.end }} ({{ formatDuration(p.durationMs) }},
            {{ p.events.length }} events)
          </summary>
          <ul>
            @for (e of p.events; track e.kind + '-' + e.id) {
              <li>
                <strong>{{ e.kind }}</strong> @ {{ e.time }} —
                <code>{{ summarize(e) }}</code>
              </li>
            }
          </ul>
        </details>
      } @empty {
        <p><em>No activity periods.</em></p>
      }
    }
  `,
})
export class EstimateComponent {
  private store = inject(Store);
  private fb = inject(FormBuilder);

  loading = this.store.selectSignal(estimateFeature.selectLoading);
  error = this.store.selectSignal(estimateFeature.selectError);
  result = this.store.selectSignal(estimateFeature.selectResult);

  form = this.fb.nonNullable.group({
    threshold: 5,
    start: '',
    end: '',
  });

  estimate(): void {
    const v = this.form.getRawValue();
    this.store.dispatch(
      EstimateActions.compute({
        request: {
          inactivityThreshold: v.threshold,
          start: v.start ? new Date(v.start).toISOString() : undefined,
          end: v.end ? new Date(v.end).toISOString() : undefined,
        },
      }),
    );
  }

  formatDuration(ms: number): string {
    const totalSec = Math.round(ms / 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return `${h}h ${m}m ${s}s`;
  }

  summarize(e: { kind: string; [k: string]: unknown }): string {
    if (e.kind === 'file_change') return `${e['changeType']} ${e['filepath']}`;
    if (e.kind === 'website_visit') return `${e['url']}`;
    if (e.kind === 'commit') return `${e['message']} (${e['repo']})`;
    return JSON.stringify(e);
  }
}
