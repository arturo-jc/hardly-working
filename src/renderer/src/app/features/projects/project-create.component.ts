import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormControl, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Store } from '@ngrx/store';

import { ProjectsActions } from './projects.actions';
import { projectsFeature } from './projects.reducer';

@Component({
  selector: 'app-project-create',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  template: `
    <section class="p-6 max-w-md mx-auto">
      <header class="mb-4">
        <a routerLink="/projects" class="text-sm text-blue-600 hover:underline">&larr; Projects</a>
        <h1 class="text-2xl font-semibold mt-2">New project</h1>
      </header>

      <label class="block text-sm font-medium mb-1">Name</label>
      <input
        type="text"
        [formControl]="name"
        class="w-full border rounded px-3 py-2 mb-3"
        placeholder="My side project"
      />

      @if (error(); as e) {
        <p class="text-sm text-red-600 mb-3">{{ e }}</p>
      }

      <button
        (click)="onCreate()"
        [disabled]="name.invalid || loading()"
        class="px-4 py-2 rounded bg-blue-600 text-white disabled:opacity-50 hover:bg-blue-700"
      >
        Create project
      </button>
    </section>
  `,
})
export class ProjectCreateComponent {
  private store = inject(Store);

  name = new FormControl('', { nonNullable: true, validators: [Validators.required] });

  loading = this.store.selectSignal(projectsFeature.selectLoading);
  error = this.store.selectSignal(projectsFeature.selectError);

  onCreate() {
    if (this.name.invalid) return;
    this.store.dispatch(ProjectsActions.create({ name: this.name.value.trim() }));
  }
}
