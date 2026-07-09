import { Component, computed, inject, input } from '@angular/core';
import { Store } from '@ngrx/store';
import { MenuItem } from 'primeng/api';
import { Breadcrumb, BreadcrumbPassThrough } from 'primeng/breadcrumb';

import { projectFeature } from '../../projects/project/project.reducer';

@Component({
  selector: 'app-project-breadcrumb',
  standalone: true,
  imports: [Breadcrumb],
  template: `<p-breadcrumb [model]="model()" [pt]="pt" />`,
})
export class ProjectBreadcrumb {
  private store = inject(Store);

  /** Trailing crumb for the current page, e.g. "Timeline". Omit on the dashboard. */
  leaf = input<string>();

  // Strip the default card chrome (Aura gives the root a filled background and
  // 1rem padding) so the trail reads as plain text flush with page content.
  pt: BreadcrumbPassThrough<Breadcrumb> = {
    root: { style: { background: 'transparent', border: 'none', padding: '0' } },
  };

  private id = this.store.selectSignal(projectFeature.selectId);
  private name = this.store.selectSignal(projectFeature.selectName);

  model = computed<MenuItem[]>(() => {
    const items: MenuItem[] = [{ label: 'Projects', routerLink: '/projects' }];

    const id = this.id();
    if (id !== null) {
      items.push({ label: this.name() || '…', routerLink: ['/projects', id] });
    }

    const leaf = this.leaf();
    if (leaf) {
      items.push({ label: leaf });
    }

    return items;
  });
}
