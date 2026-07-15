import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withHashLocation } from '@angular/router';
import { provideState, provideStore } from '@ngrx/store';
import { provideEffects } from '@ngrx/effects';
import { provideRouterStore, routerReducer } from '@ngrx/router-store';

import { routes } from './app.routes';
import { appFeature } from './app.reducer';
import * as appEffects from './app.effects';
import { projectsFeature } from './projects/projects.reducer';
import * as projectsEffects from './projects/projects.effects';
import { projectFeature } from './projects/project/project.reducer';
import * as projectEffects from './projects/project/project.effects';
import { logsFeature } from './projects/project/project-logs/project-logs.reducer';
import * as logsEffects from './projects/project/project-logs/project-logs.effects';
import { timelineWeekFeature } from './projects/project/project-timeline/timeline-week/timeline-week.reducer';
import * as timelineWeekEffects from './projects/project/project-timeline/timeline-week/timeline-week.effects';
import { timelineDayFeature } from './projects/project/project-timeline/timeline-day/timeline-day.reducer';
import * as timelineDayEffects from './projects/project/project-timeline/timeline-day/timeline-day.effects';
import { dashboardFeature } from './projects/project/project-dashboard/project-dashboard.reducer';
import * as dashboardEffects from './projects/project/project-dashboard/project-dashboard.effects';
import { activityHeatmapFeature } from './projects/project/project-dashboard/activity-heatmap/activity-heatmap.reducer';
import * as activityHeatmapEffects from './projects/project/project-dashboard/activity-heatmap/activity-heatmap.effects';
import { providePrimeNG } from 'primeng/config';
import { definePreset } from '@primeuix/themes';
import Aura from '@primeuix/themes/aura';

// Tables render inside card-style frames (border-surface wrappers), so they
// drop Aura's own fills and borders: transparent header/row/paginator
// backgrounds, no extra border below the paginator, and — in dark mode, where
// Aura maps datatable borders to surface.800 — row separators realigned to
// the content border color that cards use.
const preset = definePreset(Aura, {
  components: {
    datatable: {
      headerCell: { background: 'transparent' },
      row: { background: 'transparent' },
      paginatorBottom: { borderWidth: '0' },
      colorScheme: {
        dark: {
          root: { borderColor: '{content.border.color}' },
        },
      },
    },
    paginator: {
      root: { background: 'transparent' },
    },
  },
});

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    providePrimeNG({
      theme: { preset },
    }),
    provideRouter(routes, withHashLocation()),
    provideStore({ router: routerReducer }),
    provideState(appFeature),
    provideState(projectsFeature),
    provideState(projectFeature),
    provideState(logsFeature),
    provideState(timelineWeekFeature),
    provideState(timelineDayFeature),
    provideState(dashboardFeature),
    provideState(activityHeatmapFeature),
    provideRouterStore(),
    provideEffects(
      appEffects,
      projectsEffects,
      projectEffects,
      logsEffects,
      timelineWeekEffects,
      timelineDayEffects,
      dashboardEffects,
      activityHeatmapEffects,
    ),
  ],
};
