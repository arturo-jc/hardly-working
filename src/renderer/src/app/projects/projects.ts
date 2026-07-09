import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Store } from '@ngrx/store';

import { ProjectsActions } from './projects.actions';
import { projectsFeature } from './projects.reducer';
import { MonthBreakdownChart } from './month-breakdown-chart/month-breakdown-chart';
import { ButtonModule } from 'primeng/button';

@Component({
  selector: 'app-projects',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    ButtonModule,
    MonthBreakdownChart,
  ],
  templateUrl: './projects.html',
})
export class Projects implements OnInit {
  private store = inject(Store);
  projects = this.store.selectSignal(projectsFeature.selectProjects);
  loading = this.store.selectSignal(projectsFeature.selectLoading);
  error = this.store.selectSignal(projectsFeature.selectError);
  monthTotals = this.store.selectSignal(projectsFeature.selectMonthTotals);
  monthTotalsLoading = this.store.selectSignal(projectsFeature.selectMonthTotalsLoading);
  monthTotalsError = this.store.selectSignal(projectsFeature.selectMonthTotalsError);

  ngOnInit() {
    if (!this.loading() && this.projects().length === 0) {
      this.store.dispatch(ProjectsActions.fetchProjectsTriggered());
    }
    this.store.dispatch(ProjectsActions.fetchMonthTotalsTriggered());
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
