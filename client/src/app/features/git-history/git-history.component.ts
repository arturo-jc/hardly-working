import { Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Store } from '@ngrx/store';

import { GitHistoryActions } from './git-history.actions';
import { gitHistoryFeature } from './git-history.reducer';

@Component({
  selector: 'app-git-history',
  standalone: true,
  imports: [ReactiveFormsModule],
  template: `
    <h2>Git History</h2>
    <form [formGroup]="form" (ngSubmit)="submit()">
      <p>Repo paths (one per line):</p>
      <textarea formControlName="reposText" rows="4" cols="80"></textarea>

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
        @for (r of results(); track r.repo) {
          <li>{{ r.repo }} — imported {{ r.imported }} commits</li>
        }
      </ul>
    }
  `,
})
export class GitHistoryComponent {
  private store = inject(Store);
  private fb = inject(FormBuilder);

  loading = this.store.selectSignal(gitHistoryFeature.selectLoading);
  error = this.store.selectSignal(gitHistoryFeature.selectError);
  results = this.store.selectSignal(gitHistoryFeature.selectLastResults);

  form = this.fb.nonNullable.group({
    reposText: '',
    start: '',
    end: '',
  });

  submit(): void {
    const v = this.form.getRawValue();
    const repos = v.reposText
      .split('\n')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    this.store.dispatch(
      GitHistoryActions.import({
        repos,
        start: v.start ? new Date(v.start).toISOString() : undefined,
        end: v.end ? new Date(v.end).toISOString() : undefined,
      }),
    );
  }
}
