import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ReactiveFormsModule, FormControl, FormGroup } from '@angular/forms';
import { Store } from '@ngrx/store';
import { ButtonModule } from 'primeng/button';
import { Select } from 'primeng/select';
import { DatePicker } from 'primeng/datepicker';
import { InputNumber } from 'primeng/inputnumber';
import { TableModule } from 'primeng/table';

import { ProjectsActions } from '../projects.actions';
import { projectsFeature } from '../projects.reducer';
import type { LogFilters, LogKind } from '@shared/ipc';

@Component({
  selector: 'app-project-logs',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, ButtonModule, Select, DatePicker, InputNumber, TableModule],
  templateUrl: './project-logs.html',
})
export class ProjectLogs implements OnInit {
  private store = inject(Store);
  private route = inject(ActivatedRoute);

  projectId = 0;

  kindOptions = [
    { label: 'file_change', value: 'file_change' },
    { label: 'website_visit', value: 'website_visit' },
    { label: 'commit', value: 'commit' },
  ];

  current = this.store.selectSignal(projectsFeature.selectCurrent);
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

  ngOnInit() {
    this.projectId = Number(this.route.snapshot.paramMap.get('projectId'));
    if (this.current()?.project.id !== this.projectId) {
      this.store.dispatch(ProjectsActions.fetchProjectConfigsTriggered({ projectId: this.projectId }));
    }
    this.dispatchLoad(1);
  }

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
      ProjectsActions.deleteLogAttributionTriggered({ projectId: this.projectId, id, kind }),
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
    this.store.dispatch(ProjectsActions.fetchProjectLogsTriggered({ projectId: this.projectId, filters }));
  }
}
