import { createActionGroup, emptyProps, props } from '@ngrx/store';

import type {
  Directory,
  LogFilters,
  LogsResponse,
  Project,
  ProjectBrowserProfile,
  ProjectDetails,
  Repo,
  UrlMatchType,
  UrlRule,
  LogKind,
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

    // Delete project
    'Delete Project Triggered': props<{ projectId: number }>(),
    'Delete Project Success': props<{ projectId: number }>(),
    'Delete Project Failure': props<{ error: string }>(),

    // Directories
    'Add Directory Triggered': props<{ projectId: number; path: string }>(),
    'Add Directory Success': props<{ projectId: number; directory: Directory }>(),
    'Add Directory Failure': props<{ error: string }>(),
    'Remove Directory Triggered': props<{ projectId: number; directoryId: number }>(),
    'Remove Directory Success': props<{ projectId: number; directoryId: number }>(),
    'Remove Directory Failure': props<{ error: string }>(),

    // Repos
    'Add Repo Triggered': props<{ projectId: number; path: string }>(),
    'Add Repo Success': props<{ projectId: number; repo: Repo }>(),
    'Add Repo Failure': props<{ error: string }>(),
    'Remove Repo Triggered': props<{ projectId: number; repoId: number }>(),
    'Remove Repo Success': props<{ projectId: number; repoId: number }>(),
    'Remove Repo Failure': props<{ error: string }>(),

    // Browser profiles
    'Add Browser Profile Triggered': props<{ projectId: number; name: string; path: string }>(),
    'Add Browser Profile Success': props<{
      projectId: number;
      profile: ProjectBrowserProfile;
    }>(),
    'Add Browser Profile Failure': props<{ error: string }>(),
    'Remove Browser Profile Triggered': props<{
      projectId: number;
      projectBrowserProfileId: number;
    }>(),
    'Remove Browser Profile Success': props<{
      projectId: number;
      projectBrowserProfileId: number;
    }>(),
    'Remove Browser Profile Failure': props<{ error: string }>(),

    // URL rules
    'Add Url Rule Triggered': props<{
      projectId: number;
      projectBrowserProfileId: number;
      pattern: string;
      match_type: UrlMatchType;
    }>(),
    'Add Url Rule Success': props<{
      projectId: number;
      projectBrowserProfileId: number;
      url_rule: UrlRule;
    }>(),
    'Add Url Rule Failure': props<{ error: string }>(),
    'Remove Url Rule Triggered': props<{
      projectId: number;
      projectBrowserProfileId: number;
      urlRuleId: number;
    }>(),
    'Remove Url Rule Success': props<{
      projectId: number;
      projectBrowserProfileId: number;
      urlRuleId: number;
    }>(),
    'Remove Url Rule Failure': props<{ error: string }>(),

    // Logs
    'Fetch Project Logs Triggered': props<{ projectId: number; filters: LogFilters }>(),
    'Fetch Project Logs Success': props<{ response: LogsResponse }>(),
    'Fetch Project Logs Failure': props<{ error: string }>(),

    'Delete Log Attribution Triggered': props<{ projectId: number; id: number; kind: LogKind }>(),
    'Delete Log Attribution Success': props<{ id: number; kind: LogKind }>(),
    'Delete Log Attribution Failure': props<{ error: string }>(),
  },
});
