import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { MenuItem } from 'primeng/api';
import { Store } from '@ngrx/store';
import { Menu, MenuModule, MenuPassThrough } from 'primeng/menu';
import { ButtonModule } from 'primeng/button';
import { Select, SelectModule, SelectPassThrough } from 'primeng/select';
import { getRouterSelectors } from '@ngrx/router-store';

import { ProjectsActions } from '../../projects/projects.actions';
import { projectsFeature } from '../../projects/projects.reducer';
import { Tooltip } from 'primeng/tooltip';

const { selectRouteParam } = getRouterSelectors();

@Component({
  selector: 'app-sidebar',
  imports: [
    FormsModule,
    MenuModule,
    ButtonModule,
    SelectModule,
    Tooltip,
  ],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.scss',
})
export class Sidebar {
  private store = inject(Store);
  private router = inject(Router);
  projects = this.store.selectSignal(projectsFeature.selectList);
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
          {
            label: 'All Projects',
            icon: 'pi pi-arrow-up',
            routerLink: ['/projects'],
            routerLinkActiveOptions: { exact: true },
            ...tooltip('Projects'),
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

  onProjectChange(projectId: number) {
    const currentId = this.activeProject()?.id;
    if (!currentId) return;
    const url = this.router.url;
    const prefix = `/projects/${currentId}`;
    const suffix = url.startsWith(prefix) ? url.slice(prefix.length) : '';
    this.router.navigateByUrl(`/projects/${projectId}${suffix}`);
  }

  toggle() {
    this.collapsed.update((v) => !v);
  }

  menuPt = computed<MenuPassThrough<Menu>>(() => {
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
      submenuLabel: {
        className: 'hidden',
      }
    };
  });

  selectPt = computed<SelectPassThrough<Select>>(() => {
    const collapsed = this.collapsed();
    const rootStyle: Record<string, string> = {
      background: 'var(--p-surface-900)',
    };
    if (collapsed) {
      rootStyle['borderColor'] = 'var(--p-surface-900)';
    }

    return {
      root: { style: rootStyle },
      ...(collapsed ? { dropdown: { style: { display: 'none' } } } : {}),
      ...(collapsed ? { label: { style: { color: 'var(--p-menu-item-icon-color)'} } } : {})
    };
  });

}
