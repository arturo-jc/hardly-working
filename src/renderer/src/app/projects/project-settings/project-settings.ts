import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ReactiveFormsModule, FormControl, FormGroup, Validators } from '@angular/forms';
import { Store } from '@ngrx/store';

import { ProjectsActions } from '../projects.actions';
import { projectsFeature } from '../projects.reducer';
import type { UrlMatchType } from '@shared/ipc';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';

@Component({
  selector: 'app-project-settings',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    ButtonModule,
    InputTextModule,
  ],
  templateUrl: './project-settings.html',
})
export class ProjectSettings implements OnInit {
  private store = inject(Store);
  private route = inject(ActivatedRoute);

  current = this.store.selectSignal(projectsFeature.selectCurrent);
  loading = this.store.selectSignal(projectsFeature.selectLoading);
  error = this.store.selectSignal(projectsFeature.selectError);

  newDirectoryPath = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required],
  });
  newRepoPath = new FormControl('', { nonNullable: true, validators: [Validators.required] });
  newBrowserProfile = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    path: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });

  private urlRuleDrafts = new Map<number, { pattern: string; match_type: UrlMatchType }>();

  ngOnInit() {
    const id = Number(this.route.snapshot.paramMap.get('projectId'));
    this.store.dispatch(ProjectsActions.fetchProjectConfigsTriggered({ projectId: id }));
  }

  urlRuleDraftFor(pbpId: number) {
    let draft = this.urlRuleDrafts.get(pbpId);
    if (!draft) {
      draft = { pattern: '', match_type: 'contains' };
      this.urlRuleDrafts.set(pbpId, draft);
    }
    return draft;
  }

  setDraftPattern(pbpId: number, value: string) {
    this.urlRuleDraftFor(pbpId).pattern = value;
  }

  setDraftMatchType(pbpId: number, value: UrlMatchType) {
    this.urlRuleDraftFor(pbpId).match_type = value;
  }

  addDirectory(projectId: number) {
    const path = this.newDirectoryPath.value.trim();
    if (!path) return;
    this.store.dispatch(ProjectsActions.addDirectoryTriggered({ projectId, path }));
    this.newDirectoryPath.reset('');
  }

  removeDirectory(projectId: number, directoryId: number) {
    this.store.dispatch(ProjectsActions.removeDirectoryTriggered({ projectId, directoryId }));
  }

  addRepo(projectId: number) {
    const path = this.newRepoPath.value.trim();
    if (!path) return;
    this.store.dispatch(ProjectsActions.addRepoTriggered({ projectId, path }));
    this.newRepoPath.reset('');
  }

  removeRepo(projectId: number, repoId: number) {
    this.store.dispatch(ProjectsActions.removeRepoTriggered({ projectId, repoId }));
  }

  addBrowserProfile(projectId: number) {
    const { name, path } = this.newBrowserProfile.getRawValue();
    if (!name.trim() || !path.trim()) return;
    this.store.dispatch(
      ProjectsActions.addBrowserProfileTriggered({ projectId, name: name.trim(), path: path.trim() }),
    );
    this.newBrowserProfile.reset({ name: '', path: '' });
  }

  removeBrowserProfile(projectId: number, projectBrowserProfileId: number) {
    this.store.dispatch(
      ProjectsActions.removeBrowserProfileTriggered({ projectId, projectBrowserProfileId }),
    );
  }

  addUrlRule(projectId: number, projectBrowserProfileId: number) {
    const draft = this.urlRuleDraftFor(projectBrowserProfileId);
    if (!draft.pattern.trim()) return;
    this.store.dispatch(
      ProjectsActions.addUrlRuleTriggered({
        projectId,
        projectBrowserProfileId,
        pattern: draft.pattern.trim(),
        match_type: draft.match_type,
      }),
    );
    draft.pattern = '';
  }

  removeUrlRule(projectId: number, projectBrowserProfileId: number, urlRuleId: number) {
    this.store.dispatch(
      ProjectsActions.removeUrlRuleTriggered({ projectId, projectBrowserProfileId, urlRuleId }),
    );
  }
}
