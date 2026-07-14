import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Store } from '@ngrx/store';

import { ProjectsActions } from './projects.actions';
import {
  projectsFeature,
  selectLifetimeSummary,
  selectMonthTotalsSlice,
  selectMonthSummary,
  selectWeekSummary,
} from './projects.reducer';
import { MonthBreakdownChart } from './month-breakdown-chart/month-breakdown-chart';
import { PeriodSummaryCard } from '../shared/period-summary-card/period-summary-card';
import { ButtonModule } from 'primeng/button';

@Component({
  selector: 'app-projects',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    ButtonModule,
    MonthBreakdownChart,
    PeriodSummaryCard,
  ],
  templateUrl: './projects.html',
})
export class Projects implements OnInit {
  private store = inject(Store);
  projects = this.store.selectSignal(projectsFeature.selectProjects);
  loading = this.store.selectSignal(projectsFeature.selectLoading);
  error = this.store.selectSignal(projectsFeature.selectError);
  monthTotals = this.store.selectSignal(selectMonthTotalsSlice);
  weekSummary = this.store.selectSignal(selectWeekSummary);
  monthSummary = this.store.selectSignal(selectMonthSummary);
  lifetimeSummary = this.store.selectSignal(selectLifetimeSummary);

  ngOnInit() {
    if (!this.loading() && this.projects().length === 0) {
      this.store.dispatch(ProjectsActions.fetchProjectsTriggered());
    }
    this.store.dispatch(ProjectsActions.fetchAllPeriodTotalsTriggered());
  }

  onNewProject() {
    this.store.dispatch(ProjectsActions.createDialogOpened());
  }
}
