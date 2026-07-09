import { Component, computed, inject, input } from '@angular/core';
import { Store } from '@ngrx/store';
import { MenuItem } from 'primeng/api';
import { Breadcrumb } from 'primeng/breadcrumb';

import { projectFeature } from '../../projects/project/project.reducer';

@Component({
  selector: 'app-project-breadcrumb',
  standalone: true,
  imports: [Breadcrumb],
  template: `<p-breadcrumb [model]="model()" />`,
})
export class ProjectBreadcrumb {
  private store = inject(Store);

  /** Trailing crumb for the current page, e.g. "Timeline". Omit on the dashboard. */
  leaf = input<string>();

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
