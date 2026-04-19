import { Component, computed, DestroyRef, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormControl, FormGroup } from '@angular/forms';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { debounceTime } from 'rxjs';
import { Store } from '@ngrx/store';
import { ButtonModule } from 'primeng/button';
import { MultiSelect } from 'primeng/multiselect';
import { DatePicker } from 'primeng/datepicker';
import { TableModule, TableLazyLoadEvent } from 'primeng/table';

import { FilterPanel } from '../../../shared/filter-panel/filter-panel';
import { LogsActions } from './logs.actions';
import { logsFeature } from './logs.reducer';
import { selectCurrentProjectId } from '../../../shared/selectors';
import type { EventFilters, EventKind } from '@shared/ipc';

type ColumnKey =
  | 'time'
  | 'kind'
  | 'summary'
  | 'changeType'
  | 'filename'
  | 'filepath'
  | 'directory'
  | 'name'
  | 'url'
  | 'browserProfile'
  | 'hash'
  | 'message'
  | 'description'
  | 'repo'
  | 'extra';

@Component({
  selector: 'app-project-logs',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    ButtonModule,
    MultiSelect,
    DatePicker,
    TableModule,
    FilterPanel,
  ],
  templateUrl: './project-logs.html',
})
export class ProjectLogs {
  private store = inject(Store);
  private destroyRef = inject(DestroyRef);

  private projectId = this.store.selectSignal(selectCurrentProjectId);

  kindOptions = [
    { label: 'File change', value: 'file_change', icon: 'pi pi-file-edit' },
    { label: 'Website visit', value: 'website_visit', icon: 'pi pi-globe' },
    { label: 'Commit', value: 'commit', icon: 'pi pi-github' },
  ];

  kindMeta: Record<EventKind, { label: string; icon: string }> = {
    file_change: { label: 'File change', icon: 'pi pi-file-edit' },
    website_visit: { label: 'Website visit', icon: 'pi pi-globe' },
    commit: { label: 'Commit', icon: 'pi pi-github' },
  };

  columnOptions: { value: ColumnKey; label: string }[] = [
    { value: 'time', label: 'Time' },
    { value: 'kind', label: 'Kind' },
    { value: 'summary', label: 'Summary' },
    { value: 'changeType', label: 'File change type' },
    { value: 'filename', label: 'File name' },
    { value: 'filepath', label: 'File path' },
    { value: 'directory', label: 'File directory' },
    { value: 'name', label: 'Page title' },
    { value: 'url', label: 'URL' },
    { value: 'browserProfile', label: 'Browser profile' },
    { value: 'hash', label: 'Commit hash' },
    { value: 'message', label: 'Commit message' },
    { value: 'description', label: 'Commit description' },
    { value: 'repo', label: 'Commit repo' },
    { value: 'extra', label: 'Extra' },
  ];

  private defaultColumns: ColumnKey[] = ['time', 'kind', 'summary'];
  columnsControl = new FormControl<ColumnKey[]>(this.defaultColumns, { nonNullable: true });
  private columnsValue = toSignal(this.columnsControl.valueChanges, {
    initialValue: this.defaultColumns,
  });
  visibleColumns = computed(() => new Set(this.columnsValue()));
  visibleColumnCount = computed(() => this.columnsValue().length);

  autoFilterColumnsByKinds = signal(true);

  private commonColumns: ColumnKey[] = ['time', 'kind', 'summary'];
  private kindColumns: Record<EventKind, ColumnKey[]> = {
    file_change: ['changeType', 'filename', 'filepath', 'directory', 'extra'],
    website_visit: ['name', 'url', 'browserProfile', 'extra'],
    commit: ['hash', 'message', 'description', 'repo', 'extra'],
  };

  rowsPerPageOptions = [25, 50, 100, 250, 500];

  logs = this.store.selectSignal(logsFeature.selectLogs);
  fetchLoading = this.store.selectSignal(logsFeature.selectFetchLoading);
  fetchError = this.store.selectSignal(logsFeature.selectFetchError);
  deleteError = this.store.selectSignal(logsFeature.selectDeleteError);

  filterForm = new FormGroup({
    kinds: new FormControl<EventKind[]>([], { nonNullable: true }),
    dateRange: new FormControl<Date[] | null>(null),
  });

  private formValue = toSignal(this.filterForm.valueChanges);
  private kindsValue = toSignal(this.filterForm.controls.kinds.valueChanges, {
    initialValue: this.filterForm.controls.kinds.value,
  });

  hasFilters = computed(() => {
    const v = this.formValue() ?? {};
    return (v.kinds?.length ?? 0) > 0 || v.dateRange != null;
  });

  selectedRows = signal<any[]>([]);
  hasSelection = computed(() => this.selectedRows().length > 0);

  constructor() {
    effect(() => {
      if (!this.autoFilterColumnsByKinds()) return;
      const kinds = this.kindsValue();
      this.columnsControl.setValue(this.deriveColumnsForKinds(kinds));
    });

    this.filterForm.valueChanges
      .pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.dispatchLoad(1, this.logs()?.pageSize ?? 50));
  }

  private deriveColumnsForKinds(kinds: EventKind[]): ColumnKey[] {
    const keep = new Set<ColumnKey>(this.commonColumns);
    for (const k of kinds) {
      for (const c of this.kindColumns[k]) keep.add(c);
    }
    return this.columnOptions.map((o) => o.value).filter((v) => keep.has(v));
  }

  resetFilters() {
    this.filterForm.reset();
  }

  onRemove() {
    const projectId = this.projectId();
    if (projectId === null) return;
    const items = this.selectedRows().map((r) => ({ id: r.id, kind: r.kind }));
    if (items.length === 0) return;
    this.store.dispatch(LogsActions.deleteLogAttributionsTriggered({ projectId, items }));
    this.selectedRows.set([]);
  }

  onLazyLoad(event: TableLazyLoadEvent) {
    const rows = event.rows ?? 50;
    const page = Math.floor((event.first ?? 0) / rows) + 1;
    this.dispatchLoad(page, rows);
  }

  private dispatchLoad(page: number, pageSize: number) {
    const projectId = this.projectId();
    if (projectId === null) return;
    const v = this.filterForm.getRawValue();
    const range = v.dateRange;
    const filters: EventFilters = {
      kinds: v.kinds.length > 0 ? v.kinds : undefined,
      start: range?.[0] ? range[0].toISOString() : undefined,
      end: range?.[1] ? range[1].toISOString() : undefined,
      page,
      pageSize,
    };
    this.store.dispatch(LogsActions.fetchLogsTriggered({ projectId, filters }));
  }
}
