import { Component, computed, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ReactiveFormsModule, FormControl, Validators } from '@angular/forms';
import { Store } from '@ngrx/store';
import { getRouterSelectors } from '@ngrx/router-store';

import { ProjectsActions } from '../projects.actions';
import { projectsFeature } from '../projects.reducer';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';

const { selectRouteParam } = getRouterSelectors();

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

  private projectIdParam = this.store.selectSignal(selectRouteParam('projectId'));
  private detailsMap = this.store.selectSignal(projectsFeature.selectDetails);
  private loadingMap = this.store.selectSignal(projectsFeature.selectLoadingMap);
  private errorMap = this.store.selectSignal(projectsFeature.selectErrorMap);

  projectId = computed(() => Number(this.projectIdParam()));
  current = computed(() => this.detailsMap()[this.projectId()] ?? null);
  loading = computed(() => this.loadingMap()[this.projectId()] ?? false);
  error = computed(() => this.errorMap()[this.projectId()] ?? null);

  browserProfiles = this.store.selectSignal(projectsFeature.selectBrowserProfiles);

  newDirectoryPath = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required],
  });
  newRepoPath = new FormControl('', { nonNullable: true, validators: [Validators.required] });

  ngOnInit() {
    this.store.dispatch(ProjectsActions.fetchBrowserProfilesTriggered());
  }

  rescanBrowserProfiles() {
    this.store.dispatch(ProjectsActions.discoverBrowserProfilesTriggered());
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
}
