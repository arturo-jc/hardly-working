import { Component, computed, DestroyRef, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ReactiveFormsModule, FormControl, FormGroup } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { debounceTime } from 'rxjs';
import { Store } from '@ngrx/store';
import { ButtonModule } from 'primeng/button';
import { MultiSelect } from 'primeng/multiselect';
import { DatePicker } from 'primeng/datepicker';
import { TableModule, TableLazyLoadEvent } from 'primeng/table';
import { Tooltip } from 'primeng/tooltip';
import { getRouterSelectors } from '@ngrx/router-store';

import { ProjectsActions } from '../projects.actions';
import { projectsFeature } from '../projects.reducer';
import type { LogFilters, LogKind } from '@shared/ipc';

const { selectRouteParam } = getRouterSelectors();

@Component({
  selector: 'app-project-logs',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, ButtonModule, MultiSelect, DatePicker, TableModule, Tooltip],
  templateUrl: './project-logs.html',
})
export class ProjectLogs implements OnInit {
  private store = inject(Store);
  private destroyRef = inject(DestroyRef);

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
    dateRange: new FormControl<Date[] | null>(null),
  });

  ngOnInit() {
    this.filterForm.valueChanges
      .pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.dispatchLoad(1, this.logs()?.pageSize ?? 50));
  }

  resetFilters() {
    this.filterForm.reset();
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
    const range = v.dateRange;
    const filters: LogFilters = {
      kinds: v.kinds.length > 0 ? v.kinds : undefined,
      start: range?.[0] ? range[0].toISOString() : undefined,
      end: range?.[1] ? range[1].toISOString() : undefined,
      page,
      pageSize,
    };
    this.store.dispatch(ProjectsActions.fetchProjectLogsTriggered({ projectId: this.projectId(), filters }));
  }
}
