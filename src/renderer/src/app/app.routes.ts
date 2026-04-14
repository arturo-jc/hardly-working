import { Routes } from '@angular/router';

import { Projects } from './projects/projects/projects';
import { ProjectDashboard } from './projects/project-dashboard/project-dashboard';
import { ProjectSettings } from './projects/project-settings/project-settings';
import { ProjectLogs } from './projects/project-logs/project-logs';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'projects' },
  {
    path: 'projects',
    children: [
      {
        path: '',
        component: Projects,
      },
      {
        path: ':projectId',
        component: ProjectDashboard,
      },
      {
        path: ':projectId/config',
        component: ProjectSettings,
      },
      {
        path: ':projectId/logs',
        component: ProjectLogs,
      },
    ],
  },
];
