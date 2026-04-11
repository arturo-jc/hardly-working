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
} from './projects.service';

export const ProjectsActions = createActionGroup({
  source: 'Projects',
  events: {
    // List
    'Load List': emptyProps(),
    'Load List Success': props<{ projects: Project[] }>(),
    'Load List Failure': props<{ error: string }>(),

    // Create
    Create: props<{ name: string }>(),
    'Create Success': props<{ project: Project }>(),
    'Create Failure': props<{ error: string }>(),

    // Details
    'Load Details': props<{ projectId: number }>(),
    'Load Details Success': props<{ details: ProjectDetails }>(),
    'Load Details Failure': props<{ error: string }>(),

    // Delete project
    'Delete Project': props<{ projectId: number }>(),
    'Delete Project Success': props<{ projectId: number }>(),
    'Delete Project Failure': props<{ error: string }>(),

    // Directories
    'Add Directory': props<{ projectId: number; path: string }>(),
    'Add Directory Success': props<{ projectId: number; directory: Directory }>(),
    'Add Directory Failure': props<{ error: string }>(),
    'Remove Directory': props<{ projectId: number; directoryId: number }>(),
    'Remove Directory Success': props<{ projectId: number; directoryId: number }>(),
    'Remove Directory Failure': props<{ error: string }>(),

    // Repos
    'Add Repo': props<{ projectId: number; path: string }>(),
    'Add Repo Success': props<{ projectId: number; repo: Repo }>(),
    'Add Repo Failure': props<{ error: string }>(),
    'Remove Repo': props<{ projectId: number; repoId: number }>(),
    'Remove Repo Success': props<{ projectId: number; repoId: number }>(),
    'Remove Repo Failure': props<{ error: string }>(),

    // Browser profiles
    'Add Browser Profile': props<{ projectId: number; name: string; path: string }>(),
    'Add Browser Profile Success': props<{
      projectId: number;
      profile: ProjectBrowserProfile;
    }>(),
    'Add Browser Profile Failure': props<{ error: string }>(),
    'Remove Browser Profile': props<{
      projectId: number;
      projectBrowserProfileId: number;
    }>(),
    'Remove Browser Profile Success': props<{
      projectId: number;
      projectBrowserProfileId: number;
    }>(),
    'Remove Browser Profile Failure': props<{ error: string }>(),

    // URL rules
    'Add Url Rule': props<{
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
    'Remove Url Rule': props<{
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
    'Load Logs': props<{ projectId: number; filters: LogFilters }>(),
    'Load Logs Success': props<{ response: LogsResponse }>(),
    'Load Logs Failure': props<{ error: string }>(),

    'Delete Log Attribution': props<{ projectId: number; id: number; kind: LogKind }>(),
    'Delete Log Attribution Success': props<{ id: number; kind: LogKind }>(),
    'Delete Log Attribution Failure': props<{ error: string }>(),
  },
});
