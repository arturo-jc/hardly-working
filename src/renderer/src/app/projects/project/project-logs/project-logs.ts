import { Component, computed, DestroyRef, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormControl, FormGroup } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { debounceTime, share } from 'rxjs';
import { Store } from '@ngrx/store';
import { ButtonModule } from 'primeng/button';
import { MultiSelect } from 'primeng/multiselect';
import { DatePicker } from 'primeng/datepicker';
import { TableModule, TableLazyLoadEvent } from 'primeng/table';

import { FilterPanel, FilterPanelOption } from '../../../shared/filter-panel/filter-panel';
import { FilepathFilterPanel } from '../../../shared/filepath-filter-panel/filepath-filter-panel';
import { UrlFilterPanel } from '../../../shared/url-filter-panel/url-filter-panel';
import { LogsActions } from './project-logs.actions';
import { logsFeature } from './project-logs.reducer';
import { projectFeature } from '../project.reducer';
import { selectCurrentProjectId } from '../../../shared/selectors';
import type { EventKind, FileChangeType } from '@shared/types/event';
import type { EventFilters, FilePathFilter } from '@shared/types/filters';
import type { UrlMatchType, UrlRuleInput } from '@shared/types/project';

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

type FilterFormValue = {
  kinds: EventKind[];
  changeTypes: FileChangeType[];
  directoryIds: number[];
  repoIds: number[];
  browserProfileIds: number[];
  filePath: FilePathFilter;
  urlRules: UrlRuleInput[];
  dateRange: Date[] | null;
};

const KIND_VALUES: readonly EventKind[] = ['file_change', 'website_visit', 'commit'];
const CHANGE_TYPE_VALUES: readonly FileChangeType[] = ['create', 'modify', 'delete'];
const URL_MATCH_TYPES: readonly UrlMatchType[] = [
  'exact',
  'prefix',
  'contains',
  'regex',
  'domain',
];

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
    FilepathFilterPanel,
    UrlFilterPanel,
  ],
  templateUrl: './project-logs.html',
})
export class ProjectLogs {
  private store = inject(Store);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  private projectId = this.store.selectSignal(selectCurrentProjectId);
  private directories = this.store.selectSignal(projectFeature.selectDirectories);
  private repos = this.store.selectSignal(projectFeature.selectRepos);
  private browserProfiles = this.store.selectSignal(
    projectFeature.selectBrowserProfiles,
  );

  directoryOptions = computed<FilterPanelOption<number>[]>(() =>
    [...this.directories()]
      .sort((a, b) => a.path.localeCompare(b.path))
      .map((d) => ({ label: d.path, value: d.id })),
  );
  repoOptions = computed<FilterPanelOption<number>[]>(() =>
    [...this.repos()]
      .sort((a, b) => a.path.localeCompare(b.path))
      .map((r) => ({ label: r.path, value: r.id })),
  );
  browserProfileOptions = computed<FilterPanelOption<number>[]>(() =>
    [...this.browserProfiles()]
      .sort((a, b) => a.browserProfile.name.localeCompare(b.browserProfile.name))
      .map((p) => ({ label: p.browserProfile.name, value: p.browserProfile.id })),
  );

  kindOptions = [
    { label: 'File change', value: 'file_change', icon: 'pi pi-file-edit' },
    { label: 'Website visit', value: 'website_visit', icon: 'pi pi-globe' },
    { label: 'Commit', value: 'commit', icon: 'pi pi-github' },
  ];

  changeTypeOptions: { label: string; value: FileChangeType; icon: string }[] = [
    { label: 'Created', value: 'create', icon: 'pi pi-plus' },
    { label: 'Modified', value: 'modify', icon: 'pi pi-pencil' },
    { label: 'Deleted', value: 'delete', icon: 'pi pi-trash' },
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

  smartColumns = signal(true);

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

  private emptyFilePath: FilePathFilter = { include: [], exclude: [] };
  filterForm = new FormGroup({
    kinds: new FormControl<EventKind[]>([], { nonNullable: true }),
    changeTypes: new FormControl<FileChangeType[]>([], { nonNullable: true }),
    directoryIds: new FormControl<number[]>([], { nonNullable: true }),
    repoIds: new FormControl<number[]>([], { nonNullable: true }),
    browserProfileIds: new FormControl<number[]>([], { nonNullable: true }),
    filePath: new FormControl<FilePathFilter>(this.emptyFilePath, { nonNullable: true }),
    urlRules: new FormControl<UrlRuleInput[]>([], { nonNullable: true }),
    dateRange: new FormControl<Date[] | null>(null),
  });

  private formValue = toSignal(this.filterForm.valueChanges);

  // Mirrors the main-process `wantFile` / `wantVisit` / `wantCommit` gates in
  // src/main/ipc/projects.ts — the set of kinds the backend can actually return
  // given the current filter selection. Drives `smartColumns`.
  private effectiveKinds = computed<EventKind[]>(() => {
    const v = this.formValue() ?? {};
    const selected = v.kinds ?? [];
    const hasKinds = selected.length > 0;
    const kindAllowed = (k: EventKind) => !hasKinds || selected.includes(k);

    const hasChangeType = (v.changeTypes?.length ?? 0) > 0;
    const hasDir = (v.directoryIds?.length ?? 0) > 0;
    const hasRepo = (v.repoIds?.length ?? 0) > 0;
    const hasProfile = (v.browserProfileIds?.length ?? 0) > 0;
    const hasFilePath =
      (v.filePath?.include?.length ?? 0) > 0 ||
      (v.filePath?.exclude?.length ?? 0) > 0;
    const hasUrlRules = (v.urlRules?.length ?? 0) > 0;

    const out: EventKind[] = [];
    if (kindAllowed('file_change') && !hasRepo && !hasProfile && !hasUrlRules) {
      out.push('file_change');
    }
    if (
      kindAllowed('website_visit') &&
      !hasDir &&
      !hasRepo &&
      !hasChangeType &&
      !hasFilePath
    ) {
      out.push('website_visit');
    }
    if (
      kindAllowed('commit') &&
      !hasDir &&
      !hasProfile &&
      !hasChangeType &&
      !hasFilePath &&
      !hasUrlRules
    ) {
      out.push('commit');
    }
    return out;
  });

  hasFilters = computed(() => {
    const v = this.formValue() ?? {};
    return (
      (v.kinds?.length ?? 0) > 0 ||
      (v.changeTypes?.length ?? 0) > 0 ||
      (v.directoryIds?.length ?? 0) > 0 ||
      (v.repoIds?.length ?? 0) > 0 ||
      (v.browserProfileIds?.length ?? 0) > 0 ||
      (v.filePath?.include?.length ?? 0) > 0 ||
      (v.filePath?.exclude?.length ?? 0) > 0 ||
      (v.urlRules?.length ?? 0) > 0 ||
      v.dateRange != null
    );
  });

  selectedRows = signal<any[]>([]);
  hasSelection = computed(() => this.selectedRows().length > 0);

  constructor() {
    effect(() => {
      if (!this.smartColumns()) return;
      const kinds = this.effectiveKinds();
      this.columnsControl.setValue(this.deriveColumnsForKinds(kinds));
    });

    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => this.seedFormFromQueryParams(params));

    // Single debounced stream: fans out to both backend fetch and URL write.
    // syncFormToUrl's equality check breaks the URL → form → URL feedback loop.
    const debounced$ = this.filterForm.valueChanges.pipe(
      debounceTime(300),
      share(),
    );
    debounced$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.dispatchLoad(1, this.logs()?.pageSize ?? 50));
    debounced$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.syncFormToUrl());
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
    const includePatterns = (v.filePath.include ?? []).filter((p) => p.trim().length > 0);
    const excludePatterns = (v.filePath.exclude ?? []).filter((p) => p.trim().length > 0);
    const hasFilePath = includePatterns.length > 0 || excludePatterns.length > 0;
    const urlRules = v.urlRules
      .filter((r) => r.pattern.trim().length > 0)
      .map((r) => ({ pattern: r.pattern.trim(), matchType: r.matchType }));
    const filters: EventFilters = {
      kinds: v.kinds.length > 0 ? v.kinds : undefined,
      changeTypes: v.changeTypes.length > 0 ? v.changeTypes : undefined,
      directoryIds: v.directoryIds.length > 0 ? v.directoryIds : undefined,
      repoIds: v.repoIds.length > 0 ? v.repoIds : undefined,
      browserProfileIds:
        v.browserProfileIds.length > 0 ? v.browserProfileIds : undefined,
      filePath: hasFilePath
        ? {
            include: includePatterns.length > 0 ? includePatterns : undefined,
            exclude: excludePatterns.length > 0 ? excludePatterns : undefined,
          }
        : undefined,
      urlRules: urlRules.length > 0 ? urlRules : undefined,
      start: range?.[0] ? range[0].toISOString() : undefined,
      end: range?.[1] ? range[1].toISOString() : undefined,
      page,
      pageSize,
    };
    this.store.dispatch(LogsActions.fetchLogsTriggered({ projectId, filters }));
  }

  private seedFormFromQueryParams(params: import('@angular/router').ParamMap) {
    const next: FilterFormValue = {
      kinds: parseEnumArray(params.getAll('kinds'), KIND_VALUES),
      changeTypes: parseEnumArray(params.getAll('changeTypes'), CHANGE_TYPE_VALUES),
      directoryIds: parseNumberArray(params.getAll('directoryIds')),
      repoIds: parseNumberArray(params.getAll('repoIds')),
      browserProfileIds: parseNumberArray(params.getAll('browserProfileIds')),
      filePath: parseFilePath(params.get('filePath')),
      urlRules: parseUrlRules(params.get('urlRules')),
      dateRange: parseDateRange(params.get('start'), params.get('end')),
    };

    const current = this.filterForm.getRawValue();
    if (filterValuesEqual(current, next)) return;

    this.filterForm.setValue(next);
  }

  private syncFormToUrl() {
    const v = this.filterForm.getRawValue();
    const next = buildQueryParams(v);
    const current = currentQueryParams(this.route.snapshot.queryParamMap);
    if (queryParamsEqual(current, next)) return;
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: next,
      queryParamsHandling: 'replace',
      replaceUrl: true,
    });
  }
}

function parseEnumArray<T extends string>(
  raw: string[],
  allowed: readonly T[],
): T[] {
  const set = new Set<string>(allowed);
  const out: T[] = [];
  for (const v of raw) {
    if (set.has(v) && !out.includes(v as T)) out.push(v as T);
  }
  return out;
}

function parseNumberArray(raw: string[]): number[] {
  const out: number[] = [];
  for (const v of raw) {
    const n = Number(v);
    if (Number.isFinite(n) && !out.includes(n)) out.push(n);
  }
  return out;
}

function parseFilePath(raw: string | null): FilePathFilter {
  if (!raw) return { include: [], exclude: [] };
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { include: [], exclude: [] };
    const include = Array.isArray(parsed.include)
      ? parsed.include.filter((p: unknown): p is string => typeof p === 'string')
      : [];
    const exclude = Array.isArray(parsed.exclude)
      ? parsed.exclude.filter((p: unknown): p is string => typeof p === 'string')
      : [];
    return { include, exclude };
  } catch {
    return { include: [], exclude: [] };
  }
}

function parseUrlRules(raw: string | null): UrlRuleInput[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const matchTypes = new Set<string>(URL_MATCH_TYPES);
    const out: UrlRuleInput[] = [];
    for (const r of parsed) {
      if (!r || typeof r !== 'object') continue;
      const pattern = typeof r.pattern === 'string' ? r.pattern : null;
      const matchType = typeof r.matchType === 'string' && matchTypes.has(r.matchType)
        ? (r.matchType as UrlMatchType)
        : null;
      if (pattern == null || matchType == null) continue;
      out.push({ pattern, matchType });
    }
    return out;
  } catch {
    return [];
  }
}

function parseDateRange(startRaw: string | null, endRaw: string | null): Date[] | null {
  const start = parseIsoDate(startRaw);
  const end = parseIsoDate(endRaw);
  if (start && end) return [start, end];
  if (start) return [start];
  if (end) return [end];
  return null;
}

function parseIsoDate(raw: string | null): Date | null {
  if (!raw) return null;
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms);
}

function buildQueryParams(v: FilterFormValue): Record<string, string | string[] | null> {
  const out: Record<string, string | string[] | null> = {};
  out['kinds'] = v.kinds.length > 0 ? v.kinds : null;
  out['changeTypes'] = v.changeTypes.length > 0 ? v.changeTypes : null;
  out['directoryIds'] = v.directoryIds.length > 0 ? v.directoryIds.map(String) : null;
  out['repoIds'] = v.repoIds.length > 0 ? v.repoIds.map(String) : null;
  out['browserProfileIds'] =
    v.browserProfileIds.length > 0 ? v.browserProfileIds.map(String) : null;

  const include = (v.filePath.include ?? []).filter((p) => p.trim().length > 0);
  const exclude = (v.filePath.exclude ?? []).filter((p) => p.trim().length > 0);
  out['filePath'] =
    include.length > 0 || exclude.length > 0
      ? JSON.stringify({
          ...(include.length > 0 ? { include } : {}),
          ...(exclude.length > 0 ? { exclude } : {}),
        })
      : null;

  const rules = v.urlRules.filter((r) => r.pattern.trim().length > 0);
  out['urlRules'] = rules.length > 0 ? JSON.stringify(rules) : null;

  const range = v.dateRange;
  out['start'] = range?.[0] ? range[0].toISOString() : null;
  out['end'] = range?.[1] ? range[1].toISOString() : null;

  return out;
}

function currentQueryParams(
  params: import('@angular/router').ParamMap,
): Record<string, string | string[] | null> {
  const out: Record<string, string | string[] | null> = {
    kinds: null,
    changeTypes: null,
    directoryIds: null,
    repoIds: null,
    browserProfileIds: null,
    filePath: null,
    urlRules: null,
    start: null,
    end: null,
  };
  for (const key of Object.keys(out)) {
    const all = params.getAll(key);
    if (all.length === 0) continue;
    out[key] = all.length === 1 ? all[0] : all;
  }
  return out;
}

function queryParamsEqual(
  a: Record<string, string | string[] | null>,
  b: Record<string, string | string[] | null>,
): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if (!valueEqual(a[k], b[k])) return false;
  }
  return true;
}

function valueEqual(
  a: string | string[] | null | undefined,
  b: string | string[] | null | undefined,
): boolean {
  const aArr = Array.isArray(a) ? a : a == null ? [] : [a];
  const bArr = Array.isArray(b) ? b : b == null ? [] : [b];
  if (aArr.length !== bArr.length) return false;
  for (let i = 0; i < aArr.length; i++) if (aArr[i] !== bArr[i]) return false;
  return true;
}

function filterValuesEqual(a: FilterFormValue, b: FilterFormValue): boolean {
  return (
    arrayEqual(a.kinds, b.kinds) &&
    arrayEqual(a.changeTypes, b.changeTypes) &&
    arrayEqual(a.directoryIds, b.directoryIds) &&
    arrayEqual(a.repoIds, b.repoIds) &&
    arrayEqual(a.browserProfileIds, b.browserProfileIds) &&
    arrayEqual(a.filePath.include ?? [], b.filePath.include ?? []) &&
    arrayEqual(a.filePath.exclude ?? [], b.filePath.exclude ?? []) &&
    urlRulesEqual(a.urlRules, b.urlRules) &&
    dateRangeEqual(a.dateRange, b.dateRange)
  );
}

function arrayEqual<T>(a: readonly T[], b: readonly T[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function urlRulesEqual(a: UrlRuleInput[], b: UrlRuleInput[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].pattern !== b[i].pattern || a[i].matchType !== b[i].matchType) return false;
  }
  return true;
}

function dateRangeEqual(a: Date[] | null, b: Date[] | null): boolean {
  if (a === b) return true;
  if (a == null || b == null) return false;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i]?.getTime() !== b[i]?.getTime()) return false;
  }
  return true;
}
