import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ReactiveFormsModule, FormControl, FormGroup } from '@angular/forms';
import { Store } from '@ngrx/store';

import { ProjectsActions } from './projects.actions';
import { projectsFeature } from './projects.reducer';
import type { LogFilters, LogKind } from './projects.service';

@Component({
  selector: 'app-project-logs',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  template: `
    <section class="p-6 max-w-5xl mx-auto">
      <header class="mb-4">
        <a routerLink="/projects" class="text-sm text-blue-600 hover:underline">← Projects</a>
        <h1 class="text-2xl font-semibold mt-2">
          Logs
          @if (current(); as c) {
            <span class="text-base font-normal text-gray-500">/ {{ c.project.name }}</span>
          }
        </h1>
        <a
          [routerLink]="['/projects', projectId, 'config']"
          class="text-sm text-blue-600 hover:underline"
        >
          Edit project config
        </a>
      </header>

      <form [formGroup]="filterForm" (ngSubmit)="applyFilters()" class="grid grid-cols-5 gap-2 mb-4">
        <select formControlName="kind" class="border rounded px-2 py-1 text-sm">
          <option value="">all kinds</option>
          <option value="file_change">file_change</option>
          <option value="website_visit">website_visit</option>
          <option value="commit">commit</option>
        </select>
        <input
          type="datetime-local"
          formControlName="start"
          class="border rounded px-2 py-1 text-sm"
        />
        <input
          type="datetime-local"
          formControlName="end"
          class="border rounded px-2 py-1 text-sm"
        />
        <input
          type="number"
          formControlName="pageSize"
          min="1"
          max="500"
          class="border rounded px-2 py-1 text-sm"
        />
        <button
          type="submit"
          class="px-3 py-1 rounded bg-blue-600 text-white text-sm hover:bg-blue-700"
        >
          Apply
        </button>
      </form>

      @if (loading()) {
        <p class="text-sm text-gray-500">Loading…</p>
      }
      @if (error(); as e) {
        <p class="text-sm text-red-600 mb-3">{{ e }}</p>
      }

      @if (logs(); as l) {
        <div class="text-xs text-gray-500 mb-2">
          {{ l.total }} total · page {{ l.page }} ({{ l.pageSize }} per page)
        </div>
        <div class="overflow-x-auto border rounded">
          <table class="min-w-full text-sm">
            <thead class="bg-gray-50 text-left">
              <tr>
                <th class="px-3 py-2">Time</th>
                <th class="px-3 py-2">Kind</th>
                <th class="px-3 py-2">Detail</th>
                <th class="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody class="divide-y">
              @for (row of l.rows; track row.kind + ':' + row.id) {
                <tr>
                  <td class="px-3 py-2 whitespace-nowrap text-xs text-gray-600">
                    {{ row.time }}
                  </td>
                  <td class="px-3 py-2 text-xs">{{ row.kind }}</td>
                  <td class="px-3 py-2 text-xs">
                    @switch (row.kind) {
                      @case ('file_change') {
                        <span class="font-mono">{{ row.changeType }}</span> {{ row.filepath }}
                      }
                      @case ('website_visit') {
                        <a [href]="row.url" target="_blank" class="text-blue-600 hover:underline">
                          {{ row.name || row.url }}
                        </a>
                        <span class="text-gray-500"> ({{ row.browserProfile }})</span>
                      }
                      @case ('commit') {
                        <span class="font-mono">{{ row.hash?.slice(0, 8) }}</span> {{ row.message }}
                        <span class="text-gray-500"> — {{ row.repo }}</span>
                      }
                    }
                  </td>
                  <td class="px-3 py-2 text-right">
                    <button
                      (click)="onDelete(row.id, row.kind)"
                      class="text-red-600 hover:underline text-xs"
                      title="Remove from this project's attribution (event stays)"
                    >
                      detach
                    </button>
                  </td>
                </tr>
              }
              @if (l.rows.length === 0) {
                <tr>
                  <td colspan="4" class="px-3 py-4 text-center text-sm text-gray-500">
                    No logs.
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        <div class="flex justify-between items-center mt-3 text-sm">
          <button
            (click)="prevPage()"
            [disabled]="l.page <= 1"
            class="px-3 py-1 border rounded disabled:opacity-50"
          >
            ← Prev
          </button>
          <span class="text-xs text-gray-500">
            Showing {{ (l.page - 1) * l.pageSize + 1 }}–{{ (l.page - 1) * l.pageSize + l.rows.length }}
          </span>
          <button
            (click)="nextPage()"
            [disabled]="l.page * l.pageSize >= l.total"
            class="px-3 py-1 border rounded disabled:opacity-50"
          >
            Next →
          </button>
        </div>
      }
    </section>
  `,
})
export class ProjectLogsComponent implements OnInit {
  private store = inject(Store);
  private route = inject(ActivatedRoute);

  projectId = 0;

  current = this.store.selectSignal(projectsFeature.selectCurrent);
  logs = this.store.selectSignal(projectsFeature.selectLogs);
  filters = this.store.selectSignal(projectsFeature.selectLogFilters);
  loading = this.store.selectSignal(projectsFeature.selectLoading);
  error = this.store.selectSignal(projectsFeature.selectError);

  filterForm = new FormGroup({
    kind: new FormControl<'' | LogKind>('', { nonNullable: true }),
    start: new FormControl('', { nonNullable: true }),
    end: new FormControl('', { nonNullable: true }),
    pageSize: new FormControl<number>(50, { nonNullable: true }),
  });

  ngOnInit() {
    this.projectId = Number(this.route.snapshot.paramMap.get('projectId'));
    // Make sure we have project metadata for the title.
    if (this.current()?.project.id !== this.projectId) {
      this.store.dispatch(ProjectsActions.loadDetails({ projectId: this.projectId }));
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
      ProjectsActions.deleteLogAttribution({ projectId: this.projectId, id, kind }),
    );
  }

  private dispatchLoad(page: number) {
    const v = this.filterForm.getRawValue();
    const filters: LogFilters = {
      kind: v.kind === '' ? undefined : v.kind,
      start: v.start || undefined,
      end: v.end || undefined,
      page,
      pageSize: Number(v.pageSize) || 50,
    };
    this.store.dispatch(ProjectsActions.loadLogs({ projectId: this.projectId, filters }));
  }
}
