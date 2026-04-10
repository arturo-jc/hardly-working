import { Component, OnInit, computed, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Store } from '@ngrx/store';

import { LogActions } from './log.actions';
import { logFeature } from './log.reducer';
import type { LogFilters, LogKind } from './log.service';

@Component({
  selector: 'app-log',
  standalone: true,
  imports: [ReactiveFormsModule],
  template: `
    <h2>Log</h2>

    <form [formGroup]="form" (ngSubmit)="reload()">
      <p>
        Kind:
        <select formControlName="kind">
          <option value="">(any)</option>
          <option value="file_change">File change</option>
          <option value="website_visit">Website visit</option>
          <option value="commit">Commit</option>
        </select>
      </p>
      <p>
        Start: <input type="datetime-local" formControlName="start" />
        End: <input type="datetime-local" formControlName="end" />
      </p>
      <p>
        Directory: <input type="text" formControlName="directory" />
      </p>
      <p>
        URL contains: <input type="text" formControlName="url" />
      </p>
      <p>
        Repo: <input type="text" formControlName="repo" />
      </p>
      <p>
        Browser profile id: <input type="text" formControlName="browserProfileId" />
      </p>
      <p>
        Page size: <input type="number" formControlName="pageSize" min="1" max="500" />
      </p>
      <button type="submit">Reload</button>
    </form>

    @if (loading()) {
      <p>Loading...</p>
    }
    @if (error(); as e) {
      <p>Error: {{ e }}</p>
    }

    <p>
      Total: {{ total() }} | Page {{ page() }} / {{ totalPages() }}
      <button type="button" (click)="prev()" [disabled]="page() <= 1">Prev</button>
      <button type="button" (click)="next()" [disabled]="page() >= totalPages()">Next</button>
    </p>

    <table border="1" cellpadding="4">
      <thead>
        <tr>
          <th>id</th>
          <th>kind</th>
          <th>time</th>
          <th>details</th>
        </tr>
      </thead>
      <tbody>
        @for (row of rows(); track row.kind + '-' + row.id) {
          <tr>
            <td>{{ row.id }}</td>
            <td>{{ row.kind }}</td>
            <td>{{ row.time }}</td>
            <td>
              <pre>{{ details(row) }}</pre>
            </td>
          </tr>
        } @empty {
          <tr>
            <td colspan="4"><em>no rows</em></td>
          </tr>
        }
      </tbody>
    </table>
  `,
})
export class LogComponent implements OnInit {
  private store = inject(Store);
  private fb = inject(FormBuilder);

  rows = this.store.selectSignal(logFeature.selectRows);
  total = this.store.selectSignal(logFeature.selectTotal);
  page = this.store.selectSignal(logFeature.selectPage);
  pageSize = this.store.selectSignal(logFeature.selectPageSize);
  loading = this.store.selectSignal(logFeature.selectLoading);
  error = this.store.selectSignal(logFeature.selectError);

  totalPages = computed(() => Math.max(1, Math.ceil(this.total() / this.pageSize())));

  form = this.fb.nonNullable.group({
    kind: '' as '' | LogKind,
    start: '',
    end: '',
    directory: '',
    url: '',
    repo: '',
    browserProfileId: '',
    pageSize: 50,
  });

  ngOnInit(): void {
    this.dispatchLoad(1);
  }

  reload(): void {
    this.dispatchLoad(1);
  }

  prev(): void {
    if (this.page() > 1) this.dispatchLoad(this.page() - 1);
  }

  next(): void {
    if (this.page() < this.totalPages()) this.dispatchLoad(this.page() + 1);
  }

  details(row: { [k: string]: unknown }): string {
    const { id, kind, time, ...rest } = row;
    void id;
    void kind;
    void time;
    return JSON.stringify(rest, null, 2);
  }

  private dispatchLoad(page: number): void {
    const v = this.form.getRawValue();
    const filters: LogFilters = {
      kind: v.kind || undefined,
      start: v.start ? new Date(v.start).toISOString() : undefined,
      end: v.end ? new Date(v.end).toISOString() : undefined,
      directory: v.directory || undefined,
      url: v.url || undefined,
      repo: v.repo || undefined,
      browserProfileId: v.browserProfileId || undefined,
      page,
      pageSize: v.pageSize,
    };
    this.store.dispatch(LogActions.load({ filters }));
  }
}
