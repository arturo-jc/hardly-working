import { createActionGroup, emptyProps, props } from '@ngrx/store';

import type {
  ActivityPeriod,
  BrowserProfile,
  EventAttributionRef,
  EventFilters,
  EventsResponse,
  Project,
  ProjectDetails,
  UpdateProjectPatch,
} from '@shared/ipc';

export const ProjectsActions = createActionGroup({
  source: 'Projects',
  events: {
    // List
    'Fetch Projects Triggered': emptyProps(),
    'Fetch Projects Success': props<{ projects: Project[] }>(),
    'Fetch Projects Failure': props<{ error: string }>(),

    // Create
    'Create Dialog Opened': emptyProps(),
    'Create Dialog Closed': emptyProps(),
    'Create Triggered': props<{ name: string }>(),
    'Create Success': props<{ project: Project }>(),
    'Create Failure': props<{ error: string }>(),

    // Details
    'Fetch Project Configs Triggered': props<{ projectId: number }>(),
    'Fetch Project Configs Success': props<{ details: ProjectDetails }>(),
    'Fetch Project Configs Failure': props<{ projectId: number; error: string }>(),

    // Update project (declarative save)
    'Update Project Triggered': props<{ projectId: number; patch: UpdateProjectPatch }>(),
    'Update Project Success': props<{ details: ProjectDetails }>(),
    'Update Project Failure': props<{ projectId: number; error: string }>(),

    // Delete project
    'Delete Project Triggered': props<{ projectId: number }>(),
    'Delete Project Success': props<{ projectId: number }>(),
    'Delete Project Failure': props<{ error: string }>(),

    // Browser profiles (discovered)
    'Fetch Browser Profiles Triggered': emptyProps(),
    'Fetch Browser Profiles Success': props<{ browser_profiles: BrowserProfile[] }>(),
    'Fetch Browser Profiles Failure': props<{ error: string }>(),
    'Discover Browser Profiles Triggered': emptyProps(),
    'Discover Browser Profiles Success': props<{ browser_profiles: BrowserProfile[] }>(),
    'Discover Browser Profiles Failure': props<{ error: string }>(),

    // Logs
    'Fetch Project Logs Triggered': props<{ projectId: number; filters: EventFilters }>(),
    'Fetch Project Logs Success': props<{ response: EventsResponse }>(),
    'Fetch Project Logs Failure': props<{ error: string }>(),

    'Delete Log Attributions Triggered': props<{ projectId: number; items: EventAttributionRef[] }>(),
    'Delete Log Attributions Success': props<{ items: EventAttributionRef[] }>(),
    'Delete Log Attributions Failure': props<{ error: string }>(),

    // Activity periods
    'Fetch Activity Periods Triggered': props<{
      projectId: number;
      start: string;
      end: string;
    }>(),
    'Fetch Activity Periods Success': props<{
      projectId: number;
      periods: ActivityPeriod[];
    }>(),
    'Fetch Activity Periods Failure': props<{ projectId: number; error: string }>(),
  },
});
