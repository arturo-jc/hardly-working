import { Routes } from '@angular/router';
import { provideState } from '@ngrx/store';
import { provideEffects } from '@ngrx/effects';

import { projectsFeature } from './features/projects/projects.reducer';
import { ProjectsEffects } from './features/projects/projects.effects';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'projects' },
  {
    path: 'projects',
    providers: [provideState(projectsFeature), provideEffects(ProjectsEffects)],
    children: [
      {
        path: '',
        loadComponent: () =>
          import('./features/projects/projects-list.component').then(
            (m) => m.ProjectsListComponent,
          ),
      },
      {
        path: 'new',
        loadComponent: () =>
          import('./features/projects/project-create.component').then(
            (m) => m.ProjectCreateComponent,
          ),
      },
      {
        path: ':projectId/config',
        loadComponent: () =>
          import('./features/projects/project-config.component').then(
            (m) => m.ProjectConfigComponent,
          ),
      },
      {
        path: ':projectId/logs',
        loadComponent: () =>
          import('./features/projects/project-logs.component').then(
            (m) => m.ProjectLogsComponent,
          ),
      },
    ],
  },
];
