import { createActionGroup, emptyProps, props } from '@ngrx/store';

import type { ProjectDetails, UpdateProjectPatch } from '@shared/ipc';

export const ProjectActions = createActionGroup({
  source: 'Project',
  events: {
    'Fetch Project Triggered': props<{ projectId: number }>(),
    'Fetch Project Success': props<{ projectId: number; project: ProjectDetails }>(),
    'Fetch Project Failure': props<{ projectId: number; error: string }>(),

    'Update Project Triggered': props<{ projectId: number; patch: UpdateProjectPatch }>(),
    'Update Project Success': props<{ projectId: number; project: ProjectDetails }>(),
    'Update Project Failure': props<{ projectId: number; error: string }>(),

    'Project Cleared': emptyProps(),
  },
});
