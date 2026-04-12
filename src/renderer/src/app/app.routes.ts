import { Routes } from '@angular/router';

import { ProjectsListComponent } from './features/projects/projects-list.component';
import { ProjectCreateComponent } from './features/projects/project-create.component';
import { ProjectConfigComponent } from './features/projects/project-config.component';
import { ProjectLogsComponent } from './features/projects/project-logs.component';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'projects' },
  {
    path: 'projects',
    children: [
      {
        path: '',
        component: ProjectsListComponent,
      },
      {
        path: 'new',
        component: ProjectCreateComponent,
      },
      {
        path: ':projectId/config',
        component: ProjectConfigComponent,
      },
      {
        path: ':projectId/logs',
        component: ProjectLogsComponent,
      },
    ],
  },
];
