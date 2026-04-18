import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Store } from '@ngrx/store';

import { ProjectsActions } from '../projects.actions';
import { projectsFeature } from '../projects.reducer';
import { ButtonModule } from 'primeng/button';

@Component({
  selector: 'app-projects',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    ButtonModule,
  ],
  templateUrl: './projects.html',
})
export class Projects implements OnInit {
  private store = inject(Store);
  projects = this.store.selectSignal(projectsFeature.selectProjects);
  loading = this.store.selectSignal(projectsFeature.selectLoading);
  error = this.store.selectSignal(projectsFeature.selectError);

  ngOnInit() {
    if (!this.loading() && this.projects().length === 0) {
      this.store.dispatch(ProjectsActions.fetchProjectsTriggered());
    }
  }

  onNewProject() {
    this.store.dispatch(ProjectsActions.createDialogOpened());
  }

  onDelete(projectId: number, name: string) {
    if (confirm(`Delete project "${name}"? Attribution rows will be removed; raw events stay.`)) {
      this.store.dispatch(ProjectsActions.deleteProjectTriggered({ projectId }));
    }
  }
}
