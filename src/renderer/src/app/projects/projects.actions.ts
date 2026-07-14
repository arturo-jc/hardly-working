import { createActionGroup, emptyProps, props } from '@ngrx/store';

import type { ProjectActivityTotal } from '@shared/types/activity-period';
import type { Project } from '@shared/types/project';
import type { SummaryPeriod } from '../shared/activity-summary';

export const ProjectsActions = createActionGroup({
  source: 'Projects',
  events: {
    'Fetch Projects Triggered': emptyProps(),
    'Fetch Projects Success': props<{ projects: Project[] }>(),
    'Fetch Projects Failure': props<{ error: string }>(),

    'Fetch All Period Totals Triggered': emptyProps(),
    'Fetch Period Totals Triggered': props<{
      period: SummaryPeriod;
      start: string | null;
      end: string;
    }>(),
    'Fetch Period Totals Success': props<{
      period: SummaryPeriod;
      totals: ProjectActivityTotal[];
    }>(),
    'Fetch Period Totals Failure': props<{ period: SummaryPeriod; error: string }>(),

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
