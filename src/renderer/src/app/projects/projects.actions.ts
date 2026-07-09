import { createActionGroup, emptyProps, props } from '@ngrx/store';

import type { ProjectActivityTotal } from '@shared/types/activity-period';
import type { Project } from '@shared/types/project';

export const ProjectsActions = createActionGroup({
  source: 'Projects',
  events: {
    'Fetch Projects Triggered': emptyProps(),
    'Fetch Projects Success': props<{ projects: Project[] }>(),
    'Fetch Projects Failure': props<{ error: string }>(),

    'Fetch Month Totals Triggered': emptyProps(),
    'Fetch Month Totals Success': props<{ totals: ProjectActivityTotal[] }>(),
    'Fetch Month Totals Failure': props<{ error: string }>(),

    'Create Dialog Opened': emptyProps(),
    'Create Dialog Closed': emptyProps(),
    'Create Triggered': props<{ name: string }>(),
    'Create Success': props<{ project: Project }>(),
    'Create Failure': props<{ error: string }>(),

    'Delete Project Triggered': props<{ projectId: number }>(),
    'Delete Project Success': props<{ projectId: number }>(),
    'Delete Project Failure': props<{ error: string }>(),
  },
});
