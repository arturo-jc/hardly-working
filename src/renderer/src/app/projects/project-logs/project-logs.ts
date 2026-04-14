import { Component, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ReactiveFormsModule, FormControl, FormGroup } from '@angular/forms';
import { Store } from '@ngrx/store';
import { ButtonModule } from 'primeng/button';
import { Select } from 'primeng/select';
import { DatePicker } from 'primeng/datepicker';
import { InputNumber } from 'primeng/inputnumber';
import { TableModule } from 'primeng/table';
import { getRouterSelectors } from '@ngrx/router-store';

import { ProjectsActions } from '../projects.actions';
import { projectsFeature } from '../projects.reducer';
import type { LogFilters, LogKind } from '@shared/ipc';

const { selectRouteParam } = getRouterSelectors();

@Component({
  selector: 'app-project-logs',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, ButtonModule, Select, DatePicker, InputNumber, TableModule],
  templateUrl: './project-logs.html',
})
export class ProjectLogs {
  private store = inject(Store);

  private projectIdParam = this.store.selectSignal(selectRouteParam('projectId'));
  private detailsMap = this.store.selectSignal(projectsFeature.selectDetails);

  projectId = computed(() => Number(this.projectIdParam()));
  current = computed(() => this.detailsMap()[this.projectId()] ?? null);

  kindOptions = [
    { label: 'file_change', value: 'file_change' },
    { label: 'website_visit', value: 'website_visit' },
    { label: 'commit', value: 'commit' },
  ];

  logs = this.store.selectSignal(projectsFeature.selectLogs);
  filters = this.store.selectSignal(projectsFeature.selectLogFilters);
  loading = this.store.selectSignal(projectsFeature.selectLoading);
  error = this.store.selectSignal(projectsFeature.selectError);

  filterForm = new FormGroup({
    kind: new FormControl<'' | LogKind>('', { nonNullable: true }),
    start: new FormControl<Date | null>(null),
    end: new FormControl<Date | null>(null),
    pageSize: new FormControl<number>(50, { nonNullable: true }),
  });

  applyFilters() {
    this.dispatchLoad(1);
  }

  prevPage() {
    const cur = this.logs();
    if (!cur || cur.page <= 1) return;
    this.dispatchLoad(cur.page - 1);
  }

  nextPage() {
    const cur = this.logs();
    if (!cur) return;
    if (cur.page * cur.pageSize >= cur.total) return;
    this.dispatchLoad(cur.page + 1);
  }

  onDelete(id: number, kind: LogKind) {
    this.store.dispatch(
      ProjectsActions.deleteLogAttributionTriggered({ projectId: this.projectId(), id, kind }),
    );
  }

  private dispatchLoad(page: number) {
    const v = this.filterForm.getRawValue();
    const filters: LogFilters = {
      kind: v.kind === '' ? undefined : v.kind,
      start: v.start ? v.start.toISOString() : undefined,
      end: v.end ? v.end.toISOString() : undefined,
      page,
      pageSize: Number(v.pageSize) || 50,
    };
    this.store.dispatch(ProjectsActions.fetchProjectLogsTriggered({ projectId: this.projectId(), filters }));
  }
}
