import { Component, computed, effect, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Store } from '@ngrx/store';
import { getRouterSelectors } from '@ngrx/router-store';

import { ProjectsActions } from '../projects.actions';
import { projectsFeature } from '../projects.reducer';
import type {
  ProjectBrowserProfileInput,
  UrlMatchType,
} from '@shared/ipc';
import { ButtonModule } from 'primeng/button';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { MenuModule } from 'primeng/menu';
import { ToggleButtonModule } from 'primeng/togglebutton';
import { MenuItem } from 'primeng/api';
import {
  AutoComplete,
  AutoCompleteCompleteEvent,
  AutoCompleteModule,
} from 'primeng/autocomplete';
import { SelectInputGroup } from '../../shared/select-input-group/select-input-group';

const { selectRouteParam } = getRouterSelectors();

const MATCH_TYPE_OPTIONS: { label: string; value: UrlMatchType }[] = [
  { label: 'contains', value: 'contains' },
  { label: 'exact', value: 'exact' },
  { label: 'prefix', value: 'prefix' },
  { label: 'domain', value: 'domain' },
  { label: 'regex', value: 'regex' },
];

type DraftProfile = {
  browserProfileId: number;
  rules: { pattern: string; match_type: UrlMatchType }[];
};

type AddDraft = { pattern: string; match_type: UrlMatchType };

const EMPTY_ADD_DRAFT: AddDraft = { pattern: '', match_type: 'contains' };

@Component({
  selector: 'app-project-settings',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ButtonModule,
    InputNumberModule,
    InputTextModule,
    MenuModule,
    ToggleButtonModule,
    AutoCompleteModule,
    SelectInputGroup,
  ],
  templateUrl: './project-settings.html',
})
export class ProjectSettings implements OnInit {
  readonly matchTypeOptions = MATCH_TYPE_OPTIONS;
  private store = inject(Store);
  private pathAutocompleteRequestId = 0;

  private projectIdParam = this.store.selectSignal(selectRouteParam('projectId'));
  private detailsMap = this.store.selectSignal(projectsFeature.selectDetails);
  private loadingMap = this.store.selectSignal(projectsFeature.selectLoadingMap);
  private errorMap = this.store.selectSignal(projectsFeature.selectErrorMap);

  projectId = computed(() => Number(this.projectIdParam()));
  current = computed(() => this.detailsMap()[this.projectId()] ?? null);
  loading = computed(() => this.loadingMap()[this.projectId()] ?? false);
  error = computed(() => this.errorMap()[this.projectId()] ?? null);

  allBrowserProfiles = this.store.selectSignal(projectsFeature.selectBrowserProfiles);

  // Local declarative draft state
  draftName = signal('');
  draftPaths = signal<string[]>([]);
  draftProfiles = signal<DraftProfile[]>([]);
  addDrafts = signal<Record<number, AddDraft>>({});
  pathSuggestions = signal<string[]>([]);
  draftIdleTimeoutMinutes = signal(15);
  draftTrailingMinutes = signal(2);

  browserMenuItems: MenuItem[] = [
    {
      label: 'Refresh',
      icon: 'pi pi-sync',
      command: () => this.rescanBrowserProfiles(),
    },
  ];

  constructor() {
    effect(() => {
      const c = this.current();
      if (!c) return;
      this.draftName.set(c.project.name);
      const paths = [
        ...c.directories.map((d) => d.path),
      ];
      this.draftPaths.set(paths);
      this.draftProfiles.set(
        c.browser_profiles.map((p) => ({
          browserProfileId: p.browser_profile.id,
          rules: p.url_rules.map((r) => ({
            pattern: r.pattern,
            match_type: r.match_type,
          })),
        })),
      );
      this.draftIdleTimeoutMinutes.set(
        Math.max(1, Math.round(c.project.idle_timeout_seconds / 60)),
      );
      this.draftTrailingMinutes.set(
        Math.max(0, Math.round(c.project.trailing_duration_seconds / 60)),
      );
    });
  }

  ngOnInit() {
    this.store.dispatch(ProjectsActions.fetchBrowserProfilesTriggered());
  }

  rescanBrowserProfiles() {
    this.store.dispatch(ProjectsActions.discoverBrowserProfilesTriggered());
  }

  async completePaths(event: AutoCompleteCompleteEvent) {
    const requestId = ++this.pathAutocompleteRequestId;
    const query = event.query ?? '';

    if (!query) {
      this.pathSuggestions.set([]);
      return;
    }

    try {
      const { paths } = await window.api.projects.suggestPaths(query);
      if (requestId !== this.pathAutocompleteRequestId) return;
      this.pathSuggestions.set(paths);
    } catch {
      if (requestId !== this.pathAutocompleteRequestId) return;
      this.pathSuggestions.set([]);
    }
  }

  onPathsInputKeydown(event: KeyboardEvent, autoComplete: AutoComplete) {
    if (event.key === 'Enter' || event.key === 'NumpadEnter') {
      if (autoComplete.focusedOptionIndex() !== -1) {
        return;
      }

      const input = event.target as HTMLInputElement | null;
      const inputValue = input?.value?.trim() ?? '';
      if (!inputValue) return;

      event.preventDefault();
      if (!this.draftPaths().includes(inputValue)) {
        this.draftPaths.update((paths) => [...paths, inputValue]);
      }
      if (input) {
        input.value = '';
      }
      this.pathSuggestions.set([]);
      autoComplete.hide();
      return;
    }

    if (event.key !== 'Tab') return;

    const firstSuggestion = this.pathSuggestions()[0];
    if (!firstSuggestion) return;

    event.preventDefault();
    autoComplete.focusedOptionIndex.set(-1);

    const input = event.target as HTMLInputElement | null;
    if (!input) return;

    input.value = firstSuggestion;
    input.setSelectionRange(firstSuggestion.length, firstSuggestion.length);
  }

  onPathsBlur(_event: Event, autoComplete: AutoComplete) {
    const multiInput = autoComplete.multiInputEl?.nativeElement as HTMLInputElement | undefined;
    const singleInput = autoComplete.inputEL?.nativeElement as HTMLInputElement | undefined;
    const input = multiInput ?? singleInput;
    const inputValue = input?.value?.trim() ?? '';

    if (!inputValue) return;

    if (!this.draftPaths().includes(inputValue)) {
      this.draftPaths.update((paths) => [...paths, inputValue]);
    }
    if (input) {
      input.value = '';
    }
    this.pathSuggestions.set([]);
  }

  isProfileSelected(browserProfileId: number): boolean {
    return this.draftProfiles().some((p) => p.browserProfileId === browserProfileId);
  }

  toggleProfile(browserProfileId: number) {
    if (this.isProfileSelected(browserProfileId)) {
      this.draftProfiles.update((list) =>
        list.filter((p) => p.browserProfileId !== browserProfileId),
      );
      this.addDrafts.update((m) => {
        const { [browserProfileId]: _, ...rest } = m;
        return rest;
      });
    } else {
      this.draftProfiles.update((list) => [
        ...list,
        { browserProfileId, rules: [] },
      ]);
    }
  }

  addDraftFor(browserProfileId: number): AddDraft {
    return this.addDrafts()[browserProfileId] ?? EMPTY_ADD_DRAFT;
  }

  setAddDraftPattern(browserProfileId: number, value: string) {
    const current = this.addDraftFor(browserProfileId);
    this.addDrafts.update((m) => ({
      ...m,
      [browserProfileId]: { ...current, pattern: value },
    }));
  }

  setAddDraftMatchType(browserProfileId: number, value: UrlMatchType) {
    const current = this.addDraftFor(browserProfileId);
    this.addDrafts.update((m) => ({
      ...m,
      [browserProfileId]: { ...current, match_type: value },
    }));
  }

  canCommitAddRule(browserProfileId: number): boolean {
    return (
      this.isProfileSelected(browserProfileId) &&
      this.addDraftFor(browserProfileId).pattern.trim().length > 0
    );
  }

  commitAddRule(browserProfileId: number, addGroup: SelectInputGroup<UrlMatchType>) {
    if (!this.canCommitAddRule(browserProfileId)) return;
    const draft = this.addDraftFor(browserProfileId);
    const pattern = draft.pattern.trim();
    this.draftProfiles.update((list) =>
      list.map((p) =>
        p.browserProfileId === browserProfileId
          ? { ...p, rules: [{ pattern, match_type: draft.match_type }, ...p.rules] }
          : p,
      ),
    );
    this.addDrafts.update((m) => ({
      ...m,
      [browserProfileId]: { pattern: '', match_type: draft.match_type },
    }));
    addGroup.focus();
  }

  removeRule(browserProfileId: number, index: number) {
    this.draftProfiles.update((list) =>
      list.map((p) =>
        p.browserProfileId === browserProfileId
          ? { ...p, rules: p.rules.filter((_, i) => i !== index) }
          : p,
      ),
    );
  }

  setRulePattern(browserProfileId: number, index: number, value: string) {
    this.draftProfiles.update((list) =>
      list.map((p) =>
        p.browserProfileId === browserProfileId
          ? {
              ...p,
              rules: p.rules.map((r, i) => (i === index ? { ...r, pattern: value } : r)),
            }
          : p,
      ),
    );
  }

  setRuleMatchType(browserProfileId: number, index: number, value: UrlMatchType) {
    this.draftProfiles.update((list) =>
      list.map((p) =>
        p.browserProfileId === browserProfileId
          ? {
              ...p,
              rules: p.rules.map((r, i) => (i === index ? { ...r, match_type: value } : r)),
            }
          : p,
      ),
    );
  }

  rulesFor(browserProfileId: number) {
    return (
      this.draftProfiles().find((p) => p.browserProfileId === browserProfileId)
        ?.rules ?? []
    );
  }

  profileName(browserProfileId: number): string {
    return (
      this.allBrowserProfiles().find((bp) => bp.id === browserProfileId)?.name ?? '?'
    );
  }

  deleteProject() {
    const projectId = this.projectId();
    if (!projectId) return;
    this.store.dispatch(ProjectsActions.deleteProjectTriggered({ projectId }));
  }

  save() {
    const projectId = this.projectId();
    if (!projectId) return;
    const browserProfiles: ProjectBrowserProfileInput[] = this.draftProfiles().map(
      (p) => ({
        browserProfileId: p.browserProfileId,
        rules: p.rules
          .filter((r) => r.pattern.trim().length > 0)
          .map((r) => ({ pattern: r.pattern.trim(), match_type: r.match_type })),
      }),
    );
    const idleMinutes = this.draftIdleTimeoutMinutes();
    const trailingMinutes = Math.min(this.draftTrailingMinutes(), idleMinutes);
    this.store.dispatch(
      ProjectsActions.updateProjectTriggered({
        projectId,
        patch: {
          name: this.draftName().trim(),
          paths: this.draftPaths(),
          browserProfiles,
          idleTimeoutSeconds: idleMinutes * 60,
          trailingDurationSeconds: trailingMinutes * 60,
        },
      }),
    );
  }
}
