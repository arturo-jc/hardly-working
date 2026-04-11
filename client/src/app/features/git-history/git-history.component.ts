import { Component, OnInit, inject } from '@angular/core';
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

    <section>
      <h3>Saved repos</h3>
      @if (loading()) {
        <p>Loading...</p>
      }
      @if (error(); as e) {
        <p>Error: {{ e }}</p>
      }
      <ul>
        @for (r of repos(); track r) {
          <li>{{ r }}</li>
        } @empty {
          <li><em>none</em></li>
        }
      </ul>
      <button type="button" (click)="reload()">Reload</button>
    </section>

    <section>
      <h3>Update saved repos</h3>
      <form [formGroup]="configForm" (ngSubmit)="saveConfig()">
        <p>One absolute repo path per line:</p>
        <textarea
          formControlName="reposText"
          rows="4"
          cols="80"
          placeholder="/home/me/Code/my-project"
        ></textarea>
        <br />
        <button type="submit">Save</button>
      </form>
    </section>

    <section>
      <h3>Import</h3>
      <p>Imports commits from the saved repos above.</p>
      <form [formGroup]="importForm" (ngSubmit)="submit()">
        <p>
          Start: <input type="datetime-local" formControlName="start" />
          End: <input type="datetime-local" formControlName="end" />
        </p>

        <button type="submit" [disabled]="loading() || repos().length === 0">Import</button>
      </form>

      @if (results().length > 0) {
        <h4>Last results</h4>
        <ul>
          @for (r of results(); track r.repo) {
            <li>{{ r.repo }} — imported {{ r.imported }} commits</li>
          }
        </ul>
      }
    </section>
  `,
})
export class GitHistoryComponent implements OnInit {
  private store = inject(Store);
  private fb = inject(FormBuilder);

  repos = this.store.selectSignal(gitHistoryFeature.selectRepos);
  loading = this.store.selectSignal(gitHistoryFeature.selectLoading);
  error = this.store.selectSignal(gitHistoryFeature.selectError);
  results = this.store.selectSignal(gitHistoryFeature.selectLastResults);

  configForm = this.fb.nonNullable.group({
    reposText: '',
  });

  importForm = this.fb.nonNullable.group({
    start: '',
    end: '',
  });

  ngOnInit(): void {
    this.store.dispatch(GitHistoryActions.loadConfig());
  }

  reload(): void {
    this.store.dispatch(GitHistoryActions.loadConfig());
  }

  saveConfig(): void {
    const repos = this.configForm.controls.reposText.value
      .split('\n')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    this.store.dispatch(GitHistoryActions.updateConfig({ repos }));
  }

  submit(): void {
    const v = this.importForm.getRawValue();
    this.store.dispatch(
      GitHistoryActions.import({
        repos: this.repos(),
        start: v.start ? new Date(v.start).toISOString() : undefined,
        end: v.end ? new Date(v.end).toISOString() : undefined,
      }),
    );
  }
}
