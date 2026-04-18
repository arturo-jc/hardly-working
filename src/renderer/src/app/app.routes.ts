import { Routes } from '@angular/router';

import { Projects } from './projects/projects/projects';
import { ProjectDashboard } from './projects/project/project-dashboard/project-dashboard';
import { ProjectSettings } from './projects/project/project-settings/project-settings';
import { ProjectLogs } from './projects/project/project-logs/project-logs';
import { ProjectTimeline } from './projects/project/project-timeline/project-timeline';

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
        path: ':projectId/timeline',
        component: ProjectTimeline,
      },
      {
        path: ':projectId/logs',
        component: ProjectLogs,
      },
    ],
  },
];
