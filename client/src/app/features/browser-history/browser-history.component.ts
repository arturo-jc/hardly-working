import { Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Store } from '@ngrx/store';

import { BrowserHistoryActions } from './browser-history.actions';
import { browserHistoryFeature } from './browser-history.reducer';

@Component({
  selector: 'app-browser-history',
  standalone: true,
  imports: [ReactiveFormsModule],
  template: `
    <h2>Browser History (Chrome)</h2>
    <form [formGroup]="form" (ngSubmit)="submit()">
      <p>Profile paths (one per line):</p>
      <textarea
        formControlName="profilesText"
        rows="3"
        cols="80"
        placeholder="/home/me/.config/google-chrome/Default"
      ></textarea>

      <p>URL substrings to filter by (one per line, leave empty for all):</p>
      <textarea
        formControlName="urlsText"
        rows="3"
        cols="80"
        placeholder="github.com&#10;stackoverflow.com"
      ></textarea>

      <p>
        Start: <input type="datetime-local" formControlName="start" />
        End: <input type="datetime-local" formControlName="end" />
      </p>

      <button type="submit" [disabled]="loading()">Import</button>
    </form>

    @if (loading()) {
      <p>Importing...</p>
    }
    @if (error(); as e) {
      <p>Error: {{ e }}</p>
    }
    @if (results().length > 0) {
      <h3>Last results</h3>
      <ul>
        @for (r of results(); track r.profile) {
          <li>{{ r.profile }} — imported {{ r.imported }} visits</li>
        }
      </ul>
    }
  `,
})
export class BrowserHistoryComponent {
  private store = inject(Store);
  private fb = inject(FormBuilder);

  loading = this.store.selectSignal(browserHistoryFeature.selectLoading);
  error = this.store.selectSignal(browserHistoryFeature.selectError);
  results = this.store.selectSignal(browserHistoryFeature.selectLastResults);

  form = this.fb.nonNullable.group({
    profilesText: '',
    urlsText: '',
    start: '',
    end: '',
  });

  submit(): void {
    const v = this.form.getRawValue();
    const profiles = v.profilesText
      .split('\n')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    const urls = v.urlsText
      .split('\n')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    this.store.dispatch(
      BrowserHistoryActions.import({
        profiles,
        urls,
        start: v.start ? new Date(v.start).toISOString() : undefined,
        end: v.end ? new Date(v.end).toISOString() : undefined,
      }),
    );
  }
}
