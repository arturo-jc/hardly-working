import { Component, OnInit, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Store } from '@ngrx/store';

import { WatcherActions } from './watcher.actions';
import { watcherFeature } from './watcher.reducer';

@Component({
  selector: 'app-watcher',
  standalone: true,
  imports: [ReactiveFormsModule],
  template: `
    <h2>File System Watcher</h2>

    <section>
      <h3>Currently watched directories</h3>
      @if (loading()) {
        <p>Loading...</p>
      }
      @if (error(); as e) {
        <p>Error: {{ e }}</p>
      }
      <ul>
        @for (d of directories(); track d) {
          <li>{{ d }}</li>
        } @empty {
          <li><em>none</em></li>
        }
      </ul>
      <button type="button" (click)="reload()">Reload</button>
      <button type="button" (click)="restart()">Restart Watcher</button>
    </section>

    <section>
      <h3>Update directories</h3>
      <form [formGroup]="form" (ngSubmit)="save()">
        <p>One absolute path per line:</p>
        <textarea
          formControlName="directoriesText"
          rows="6"
          cols="80"
          placeholder="/home/me/projects/foo&#10;/home/me/notes"
        ></textarea>
        <br />
        <button type="submit">Save & Restart</button>
      </form>
    </section>
  `,
})
export class WatcherComponent implements OnInit {
  private store = inject(Store);
  private fb = inject(FormBuilder);

  directories = this.store.selectSignal(watcherFeature.selectDirectories);
  loading = this.store.selectSignal(watcherFeature.selectLoading);
  error = this.store.selectSignal(watcherFeature.selectError);

  form = this.fb.nonNullable.group({
    directoriesText: '',
  });

  ngOnInit(): void {
    this.store.dispatch(WatcherActions.loadConfig());
  }

  reload(): void {
    this.store.dispatch(WatcherActions.loadConfig());
  }

  restart(): void {
    this.store.dispatch(WatcherActions.restart());
  }

  save(): void {
    const directories = this.form.controls.directoriesText.value
      .split('\n')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    this.store.dispatch(WatcherActions.updateConfig({ directories }));
  }
}
