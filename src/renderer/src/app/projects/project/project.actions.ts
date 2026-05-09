import { createActionGroup, emptyProps, props } from '@ngrx/store';

import type { ProjectDetails, UpdateProjectPatch } from '@shared/types/project';

export const ProjectActions = createActionGroup({
  source: 'Project',
  events: {
    'Fetch Project Triggered': props<{ projectId: number }>(),
    'Fetch Project Success': props<{ project: ProjectDetails }>(),
    'Fetch Project Failure': props<{ error: string }>(),

    'Update Project Triggered': props<{ projectId: number; patch: UpdateProjectPatch }>(),
    'Update Project Success': props<{ project: ProjectDetails }>(),
    'Update Project Failure': props<{ error: string }>(),

    'Project Cleared': emptyProps(),
  },
});
