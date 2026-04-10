import { Routes } from '@angular/router';
import { provideState } from '@ngrx/store';
import { provideEffects } from '@ngrx/effects';

import { watcherFeature } from './features/watcher/watcher.reducer';
import { WatcherEffects } from './features/watcher/watcher.effects';
import { browserHistoryFeature } from './features/browser-history/browser-history.reducer';
import { BrowserHistoryEffects } from './features/browser-history/browser-history.effects';
import { gitHistoryFeature } from './features/git-history/git-history.reducer';
import { GitHistoryEffects } from './features/git-history/git-history.effects';
import { logFeature } from './features/log/log.reducer';
import { LogEffects } from './features/log/log.effects';
import { estimateFeature } from './features/estimate/estimate.reducer';
import { EstimateEffects } from './features/estimate/estimate.effects';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'watcher' },
  {
    path: 'watcher',
    providers: [provideState(watcherFeature), provideEffects(WatcherEffects)],
    loadComponent: () =>
      import('./features/watcher/watcher.component').then((m) => m.WatcherComponent),
  },
  {
    path: 'browser-history',
    providers: [provideState(browserHistoryFeature), provideEffects(BrowserHistoryEffects)],
    loadComponent: () =>
      import('./features/browser-history/browser-history.component').then(
        (m) => m.BrowserHistoryComponent,
      ),
  },
  {
    path: 'git-history',
    providers: [provideState(gitHistoryFeature), provideEffects(GitHistoryEffects)],
    loadComponent: () =>
      import('./features/git-history/git-history.component').then((m) => m.GitHistoryComponent),
  },
  {
    path: 'log',
    providers: [provideState(logFeature), provideEffects(LogEffects)],
    loadComponent: () => import('./features/log/log.component').then((m) => m.LogComponent),
  },
  {
    path: 'estimate',
    providers: [provideState(estimateFeature), provideEffects(EstimateEffects)],
    loadComponent: () =>
      import('./features/estimate/estimate.component').then((m) => m.EstimateComponent),
  },
];
