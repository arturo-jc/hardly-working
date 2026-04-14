import { Component, computed, inject, signal } from '@angular/core';
import { MenuItem } from 'primeng/api';
import { Store } from '@ngrx/store';
import { Menu, MenuModule, MenuPassThrough } from 'primeng/menu';
import { ButtonModule } from 'primeng/button';
import { getRouterSelectors } from '@ngrx/router-store';

import { ProjectsActions } from '../../projects/projects.actions';
import { projectsFeature } from '../../projects/projects.reducer';

const { selectRouteParam } = getRouterSelectors();

@Component({
  selector: 'app-sidebar',
  imports: [MenuModule, ButtonModule],
  templateUrl: './sidebar.html',
})
export class Sidebar {
  private store = inject(Store);
  private projects = this.store.selectSignal(projectsFeature.selectList);
  private projectIdParam = this.store.selectSignal(selectRouteParam('projectId'));

  activeProject = computed(() => {
    const idStr = this.projectIdParam();
    if (!idStr) return null;
    const id = Number(idStr);
    return this.projects().find((p) => p.id === id) ?? null;
  });

  collapsed = signal(false);

  menuItems = computed<MenuItem[]>(() => {
    const project = this.activeProject();
    const collapsed = this.collapsed();
    const tooltip = (label: string) =>
      collapsed ? { tooltipOptions: { tooltipLabel: label, tooltipPosition: 'right' as const } } : {};

    if (project) {
      return [{
        items: [
          {
            label: 'Dashboard',
            icon: 'pi pi-objects-column',
            routerLink: ['/projects', project.id],
            routerLinkActiveOptions: { exact: true },
            ...tooltip('Dashboard'),
          },
          {
            label: 'Settings',
            icon: 'pi pi-cog',
            routerLink: ['/projects', project.id, 'config'],
            ...tooltip('Settings'),
          },
          {
            label: 'Logs',
            icon: 'pi pi-list',
            routerLink: ['/projects', project.id, 'logs'],
            ...tooltip('Logs'),
          },
        ],
      }];
    }

    return [{
      items: [
        {
          label: 'Projects',
          icon: 'pi pi-folder',
          routerLink: ['/projects'],
          routerLinkActiveOptions: { exact: true },
          ...tooltip('Projects'),
        },
        {
          label: 'New Project',
          icon: 'pi pi-plus',
          command: () => this.store.dispatch(ProjectsActions.createDialogOpened()),
          ...tooltip('New Project'),
        },
      ],
    }];
  });

  toggle() {
    this.collapsed.update((v) => !v);
  }

  pt = computed<MenuPassThrough<Menu>>(() => {
    const collapsed = this.collapsed();

    return {
      root: {
        className: 'border-0',
      },
      itemLabel: {
        className: collapsed
          ? 'opacity-0 whitespace-nowrap overflow-hidden transition-opacity duration-150'
          : 'whitespace-nowrap overflow-hidden transition-opacity duration-150',
      },
    };
  });
}
