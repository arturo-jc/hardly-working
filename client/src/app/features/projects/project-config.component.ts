import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ReactiveFormsModule, FormControl, FormGroup, Validators } from '@angular/forms';
import { Store } from '@ngrx/store';

import { ProjectsActions } from './projects.actions';
import { projectsFeature } from './projects.reducer';
import type { UrlMatchType } from './projects.service';

@Component({
  selector: 'app-project-config',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  template: `
    <section class="p-6 max-w-3xl mx-auto">
      <header class="mb-4">
        <a routerLink="/projects" class="text-sm text-blue-600 hover:underline">← Projects</a>
      </header>

      @if (loading() && !current()) {
        <p class="text-sm text-gray-500">Loading…</p>
      }
      @if (error(); as e) {
        <p class="text-sm text-red-600 mb-3">{{ e }}</p>
      }

      @if (current(); as c) {
        <div class="flex items-center justify-between mb-6">
          <h1 class="text-2xl font-semibold">{{ c.project.name }}</h1>
          <a
            [routerLink]="['/projects', c.project.id, 'logs']"
            class="text-sm px-3 py-1.5 rounded border hover:bg-gray-50"
          >
            View logs
          </a>
        </div>

        <!-- Directories -->
        <section class="mb-8">
          <h2 class="text-lg font-medium mb-2">Directories</h2>
          <p class="text-xs text-gray-500 mb-2">
            Watched filesystem paths. File changes here are attributed to this project.
          </p>
          <ul class="border rounded divide-y mb-3">
            @for (d of c.directories; track d.id) {
              <li class="flex items-center justify-between px-3 py-2 text-sm">
                <code>{{ d.path }}</code>
                <button
                  (click)="removeDirectory(c.project.id, d.id)"
                  class="text-red-600 hover:underline"
                >
                  remove
                </button>
              </li>
            }
            @if (c.directories.length === 0) {
              <li class="px-3 py-2 text-sm text-gray-500">No directories yet.</li>
            }
          </ul>
          <div class="flex gap-2">
            <input
              [formControl]="newDirectoryPath"
              placeholder="/absolute/path/to/dir"
              class="flex-1 border rounded px-3 py-1.5 text-sm"
            />
            <button
              (click)="addDirectory(c.project.id)"
              [disabled]="newDirectoryPath.invalid"
              class="px-3 py-1.5 rounded bg-blue-600 text-white text-sm disabled:opacity-50 hover:bg-blue-700"
            >
              Add
            </button>
          </div>
        </section>

        <!-- Repos -->
        <section class="mb-8">
          <h2 class="text-lg font-medium mb-2">Git repos</h2>
          <p class="text-xs text-gray-500 mb-2">
            Repos whose commits will be attributed to this project (sync coming later).
          </p>
          <ul class="border rounded divide-y mb-3">
            @for (r of c.repos; track r.id) {
              <li class="flex items-center justify-between px-3 py-2 text-sm">
                <code>{{ r.path }}</code>
                <button
                  (click)="removeRepo(c.project.id, r.id)"
                  class="text-red-600 hover:underline"
                >
                  remove
                </button>
              </li>
            }
            @if (c.repos.length === 0) {
              <li class="px-3 py-2 text-sm text-gray-500">No repos yet.</li>
            }
          </ul>
          <div class="flex gap-2">
            <input
              [formControl]="newRepoPath"
              placeholder="/absolute/path/to/repo"
              class="flex-1 border rounded px-3 py-1.5 text-sm"
            />
            <button
              (click)="addRepo(c.project.id)"
              [disabled]="newRepoPath.invalid"
              class="px-3 py-1.5 rounded bg-blue-600 text-white text-sm disabled:opacity-50 hover:bg-blue-700"
            >
              Add
            </button>
          </div>
        </section>

        <!-- Browser profiles -->
        <section class="mb-8">
          <h2 class="text-lg font-medium mb-2">Browser profiles</h2>
          <p class="text-xs text-gray-500 mb-2">
            Chrome profile paths plus URL rules that decide which visits attribute here.
          </p>
          <ul class="border rounded divide-y mb-3">
            @for (p of c.browser_profiles; track p.id) {
              <li class="px-3 py-2 text-sm">
                <div class="flex items-center justify-between">
                  <div>
                    <div class="font-medium">{{ p.browser_profile.name }}</div>
                    <code class="text-xs text-gray-500">{{ p.browser_profile.path }}</code>
                  </div>
                  <button
                    (click)="removeBrowserProfile(c.project.id, p.id)"
                    class="text-red-600 hover:underline"
                  >
                    remove
                  </button>
                </div>

                <div class="mt-2 ml-4">
                  <div class="text-xs text-gray-600 mb-1">URL rules</div>
                  <ul class="space-y-1">
                    @for (r of p.url_rules; track r.id) {
                      <li class="flex items-center justify-between text-xs">
                        <span
                          ><span class="font-mono">{{ r.match_type }}</span> :
                          <code>{{ r.pattern }}</code></span
                        >
                        <button
                          (click)="removeUrlRule(c.project.id, p.id, r.id)"
                          class="text-red-600 hover:underline"
                        >
                          remove
                        </button>
                      </li>
                    }
                    @if (p.url_rules.length === 0) {
                      <li class="text-xs text-gray-400">no rules — nothing will attribute</li>
                    }
                  </ul>
                  <div class="flex gap-2 mt-2">
                    <select
                      [value]="urlRuleDraftFor(p.id).match_type"
                      (change)="setDraftMatchType(p.id, $any($event.target).value)"
                      class="border rounded px-2 py-1 text-xs"
                    >
                      <option value="contains">contains</option>
                      <option value="exact">exact</option>
                      <option value="prefix">prefix</option>
                      <option value="domain">domain</option>
                      <option value="regex">regex</option>
                    </select>
                    <input
                      [value]="urlRuleDraftFor(p.id).pattern"
                      (input)="setDraftPattern(p.id, $any($event.target).value)"
                      placeholder="pattern"
                      class="flex-1 border rounded px-2 py-1 text-xs"
                    />
                    <button
                      (click)="addUrlRule(c.project.id, p.id)"
                      class="px-2 py-1 rounded bg-blue-600 text-white text-xs hover:bg-blue-700"
                    >
                      Add rule
                    </button>
                  </div>
                </div>
              </li>
            }
            @if (c.browser_profiles.length === 0) {
              <li class="px-3 py-2 text-sm text-gray-500">No browser profiles yet.</li>
            }
          </ul>
          <div [formGroup]="newBrowserProfile" class="flex gap-2">
            <input
              formControlName="name"
              placeholder="Profile name (e.g. Work)"
              class="w-32 border rounded px-3 py-1.5 text-sm"
            />
            <input
              formControlName="path"
              placeholder="/path/to/Chrome/Profile"
              class="flex-1 border rounded px-3 py-1.5 text-sm"
            />
            <button
              (click)="addBrowserProfile(c.project.id)"
              [disabled]="newBrowserProfile.invalid"
              class="px-3 py-1.5 rounded bg-blue-600 text-white text-sm disabled:opacity-50 hover:bg-blue-700"
            >
              Add
            </button>
          </div>
        </section>
      }
    </section>
  `,
})
export class ProjectConfigComponent implements OnInit {
  private store = inject(Store);
  private route = inject(ActivatedRoute);

  current = this.store.selectSignal(projectsFeature.selectCurrent);
  loading = this.store.selectSignal(projectsFeature.selectLoading);
  error = this.store.selectSignal(projectsFeature.selectError);

  newDirectoryPath = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required],
  });
  newRepoPath = new FormControl('', { nonNullable: true, validators: [Validators.required] });
  newBrowserProfile = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    path: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });

  // URL rule drafts are local UI state keyed by project_browser_profile_id.
  private urlRuleDrafts = new Map<number, { pattern: string; match_type: UrlMatchType }>();

  ngOnInit() {
    const id = Number(this.route.snapshot.paramMap.get('projectId'));
    this.store.dispatch(ProjectsActions.loadDetails({ projectId: id }));
  }

  urlRuleDraftFor(pbpId: number) {
    let draft = this.urlRuleDrafts.get(pbpId);
    if (!draft) {
      draft = { pattern: '', match_type: 'contains' };
      this.urlRuleDrafts.set(pbpId, draft);
    }
    return draft;
  }

  setDraftPattern(pbpId: number, value: string) {
    this.urlRuleDraftFor(pbpId).pattern = value;
  }

  setDraftMatchType(pbpId: number, value: UrlMatchType) {
    this.urlRuleDraftFor(pbpId).match_type = value;
  }

  addDirectory(projectId: number) {
    const path = this.newDirectoryPath.value.trim();
    if (!path) return;
    this.store.dispatch(ProjectsActions.addDirectory({ projectId, path }));
    this.newDirectoryPath.reset('');
  }

  removeDirectory(projectId: number, directoryId: number) {
    this.store.dispatch(ProjectsActions.removeDirectory({ projectId, directoryId }));
  }

  addRepo(projectId: number) {
    const path = this.newRepoPath.value.trim();
    if (!path) return;
    this.store.dispatch(ProjectsActions.addRepo({ projectId, path }));
    this.newRepoPath.reset('');
  }

  removeRepo(projectId: number, repoId: number) {
    this.store.dispatch(ProjectsActions.removeRepo({ projectId, repoId }));
  }

  addBrowserProfile(projectId: number) {
    const { name, path } = this.newBrowserProfile.getRawValue();
    if (!name.trim() || !path.trim()) return;
    this.store.dispatch(
      ProjectsActions.addBrowserProfile({ projectId, name: name.trim(), path: path.trim() }),
    );
    this.newBrowserProfile.reset({ name: '', path: '' });
  }

  removeBrowserProfile(projectId: number, projectBrowserProfileId: number) {
    this.store.dispatch(
      ProjectsActions.removeBrowserProfile({ projectId, projectBrowserProfileId }),
    );
  }

  addUrlRule(projectId: number, projectBrowserProfileId: number) {
    const draft = this.urlRuleDraftFor(projectBrowserProfileId);
    if (!draft.pattern.trim()) return;
    this.store.dispatch(
      ProjectsActions.addUrlRule({
        projectId,
        projectBrowserProfileId,
        pattern: draft.pattern.trim(),
        match_type: draft.match_type,
      }),
    );
    draft.pattern = '';
  }

  removeUrlRule(projectId: number, projectBrowserProfileId: number, urlRuleId: number) {
    this.store.dispatch(
      ProjectsActions.removeUrlRule({ projectId, projectBrowserProfileId, urlRuleId }),
    );
  }
}
