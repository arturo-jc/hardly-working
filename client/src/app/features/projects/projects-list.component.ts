import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Store } from '@ngrx/store';

import { ProjectsActions } from './projects.actions';
import { projectsFeature } from './projects.reducer';

@Component({
  selector: 'app-projects-list',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <section class="p-6 max-w-3xl mx-auto">
      <header class="flex items-center justify-between mb-6">
        <h1 class="text-2xl font-semibold">Projects</h1>
        <a
          routerLink="/projects/new"
          class="px-3 py-1.5 rounded bg-blue-600 text-white text-sm hover:bg-blue-700"
        >
          New project
        </a>
      </header>

      @if (loading()) {
        <p class="text-sm text-gray-500">Loading…</p>
      }
      @if (error(); as e) {
        <p class="text-sm text-red-600 mb-3">{{ e }}</p>
      }

      @if (projects().length === 0 && !loading()) {
        <p class="text-sm text-gray-600">
          No projects yet. Create one to start tracking activity.
        </p>
      }

      <ul class="divide-y border rounded">
        @for (p of projects(); track p.id) {
          <li class="flex items-center justify-between px-4 py-3">
            <div>
              <div class="font-medium">{{ p.name }}</div>
              <div class="text-xs text-gray-500">Updated {{ p.last_updated_at }}</div>
            </div>
            <div class="flex gap-2 text-sm">
              <a
                [routerLink]="['/projects', p.id, 'config']"
                class="px-2 py-1 rounded border hover:bg-gray-50"
                >Config</a
              >
              <a
                [routerLink]="['/projects', p.id, 'logs']"
                class="px-2 py-1 rounded border hover:bg-gray-50"
                >Logs</a
              >
              <button
                (click)="onDelete(p.id, p.name)"
                class="px-2 py-1 rounded border text-red-600 hover:bg-red-50"
              >
                Delete
              </button>
            </div>
          </li>
        }
      </ul>
    </section>
  `,
})
export class ProjectsListComponent implements OnInit {
  private store = inject(Store);

  projects = this.store.selectSignal(projectsFeature.selectList);
  loading = this.store.selectSignal(projectsFeature.selectLoading);
  error = this.store.selectSignal(projectsFeature.selectError);

  ngOnInit() {
    this.store.dispatch(ProjectsActions.loadList());
  }

  onDelete(projectId: number, name: string) {
    if (confirm(`Delete project "${name}"? Attribution rows will be removed; raw events stay.`)) {
      this.store.dispatch(ProjectsActions.deleteProject({ projectId }));
    }
  }
}
