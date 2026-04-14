import { Component, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ReactiveFormsModule, FormControl, FormGroup } from '@angular/forms';
import { Store } from '@ngrx/store';
import { ButtonModule } from 'primeng/button';
import { MultiSelect } from 'primeng/multiselect';
import { DatePicker } from 'primeng/datepicker';
import { TableModule, TableLazyLoadEvent } from 'primeng/table';
import { getRouterSelectors } from '@ngrx/router-store';

import { ProjectsActions } from '../projects.actions';
import { projectsFeature } from '../projects.reducer';
import type { LogFilters, LogKind } from '@shared/ipc';

const { selectRouteParam } = getRouterSelectors();

@Component({
  selector: 'app-project-logs',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, ButtonModule, MultiSelect, DatePicker, TableModule],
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

  rowsPerPageOptions = [25, 50, 100, 250, 500];

  logs = this.store.selectSignal(projectsFeature.selectLogs);
  filters = this.store.selectSignal(projectsFeature.selectLogFilters);
  loading = this.store.selectSignal(projectsFeature.selectLoading);
  error = this.store.selectSignal(projectsFeature.selectError);

  filterForm = new FormGroup({
    kinds: new FormControl<LogKind[]>([], { nonNullable: true }),
    start: new FormControl<Date | null>(null),
    end: new FormControl<Date | null>(null),
  });

  applyFilters() {
    this.dispatchLoad(1, this.logs()?.pageSize ?? 50);
  }

  onLazyLoad(event: TableLazyLoadEvent) {
    const rows = event.rows ?? 50;
    const page = Math.floor((event.first ?? 0) / rows) + 1;
    this.dispatchLoad(page, rows);
  }

  onDelete(id: number, kind: LogKind) {
    this.store.dispatch(
      ProjectsActions.deleteLogAttributionTriggered({ projectId: this.projectId(), id, kind }),
    );
  }

  private dispatchLoad(page: number, pageSize: number) {
    const v = this.filterForm.getRawValue();
    const filters: LogFilters = {
      kinds: v.kinds.length > 0 ? v.kinds : undefined,
      start: v.start ? v.start.toISOString() : undefined,
      end: v.end ? v.end.toISOString() : undefined,
      page,
      pageSize,
    };
    this.store.dispatch(ProjectsActions.fetchProjectLogsTriggered({ projectId: this.projectId(), filters }));
  }
}
