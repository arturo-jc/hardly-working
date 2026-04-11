import { Component, OnInit, inject } from '@angular/core';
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

    <section>
      <h3>Saved config</h3>
      @if (loading()) {
        <p>Loading...</p>
      }
      @if (error(); as e) {
        <p>Error: {{ e }}</p>
      }
      <h4>Profiles</h4>
      <ul>
        @for (p of profiles(); track p) {
          <li>{{ p }}</li>
        } @empty {
          <li><em>none</em></li>
        }
      </ul>
      <h4>URL filters</h4>
      <ul>
        @for (u of urls(); track u) {
          <li>{{ u }}</li>
        } @empty {
          <li><em>none (imports all visits)</em></li>
        }
      </ul>
      <button type="button" (click)="reload()">Reload</button>
    </section>

    <section>
      <h3>Update saved config</h3>
      <form [formGroup]="configForm" (ngSubmit)="saveConfig()">
        <p>Chrome profile paths (one absolute path per line):</p>
        <textarea
          formControlName="profilesText"
          rows="4"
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
        <br />
        <button type="submit">Save</button>
      </form>
    </section>

    <section>
      <h3>Import</h3>
      <p>Imports visits from the saved profiles, filtered by the saved URL substrings.</p>
      <form [formGroup]="importForm" (ngSubmit)="submit()">
        <p>
          Start: <input type="datetime-local" formControlName="start" />
          End: <input type="datetime-local" formControlName="end" />
        </p>

        <button type="submit" [disabled]="loading() || profiles().length === 0">Import</button>
      </form>

      @if (results().length > 0) {
        <h4>Last results</h4>
        <ul>
          @for (r of results(); track r.profile) {
            <li>{{ r.profile }} — imported {{ r.imported }} visits</li>
          }
        </ul>
      }
    </section>
  `,
})
export class BrowserHistoryComponent implements OnInit {
  private store = inject(Store);
  private fb = inject(FormBuilder);

  profiles = this.store.selectSignal(browserHistoryFeature.selectProfiles);
  urls = this.store.selectSignal(browserHistoryFeature.selectUrls);
  loading = this.store.selectSignal(browserHistoryFeature.selectLoading);
  error = this.store.selectSignal(browserHistoryFeature.selectError);
  results = this.store.selectSignal(browserHistoryFeature.selectLastResults);

  configForm = this.fb.nonNullable.group({
    profilesText: '',
    urlsText: '',
  });

  importForm = this.fb.nonNullable.group({
    start: '',
    end: '',
  });

  ngOnInit(): void {
    this.store.dispatch(BrowserHistoryActions.loadConfig());
  }

  reload(): void {
    this.store.dispatch(BrowserHistoryActions.loadConfig());
  }

  saveConfig(): void {
    const v = this.configForm.getRawValue();
    const profiles = v.profilesText
      .split('\n')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    const urls = v.urlsText
      .split('\n')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    this.store.dispatch(BrowserHistoryActions.updateConfig({ profiles, urls }));
  }

  submit(): void {
    const v = this.importForm.getRawValue();
    this.store.dispatch(
      BrowserHistoryActions.import({
        profiles: this.profiles(),
        urls: this.urls(),
        start: v.start ? new Date(v.start).toISOString() : undefined,
        end: v.end ? new Date(v.end).toISOString() : undefined,
      }),
    );
  }
}
