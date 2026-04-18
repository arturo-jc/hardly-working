import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { MenuItem, TreeNode } from 'primeng/api';
import { Store } from '@ngrx/store';
import { Menu, MenuModule, MenuPassThrough } from 'primeng/menu';
import { ButtonModule } from 'primeng/button';
import { TreeSelect, TreeSelectModule, TreeSelectPassThrough } from 'primeng/treeselect';
import { getRouterSelectors } from '@ngrx/router-store';

import { ProjectsActions } from '../../projects/projects.actions';
import { projectsFeature } from '../../projects/projects.reducer';
import { Tooltip } from 'primeng/tooltip';

const { selectRouteParam, selectUrl } = getRouterSelectors();

@Component({
  selector: 'app-sidebar',
  imports: [
    FormsModule,
    MenuModule,
    ButtonModule,
    TreeSelectModule,
    Tooltip,
  ],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.scss',
})
export class Sidebar {
  private store = inject(Store);
  private router = inject(Router);
  projects = this.store.selectSignal(projectsFeature.selectProjects);
  private projectIdParam = this.store.selectSignal(selectRouteParam('projectId'));
  private currentUrl = this.store.selectSignal(selectUrl);

  activeProject = computed(() => {
    const idStr = this.projectIdParam();
    if (!idStr) return null;
    const id = Number(idStr);
    return this.projects().find((p) => p.id === id) ?? null;
  });

  treeOptions = computed<TreeNode[]>(() => [{
    key: 'root',
    label: 'Projects',
    icon: 'pi pi-folder',
    expanded: true,
    children: this.projects().map((p) => ({
      key: String(p.id),
      label: p.name,
      icon: 'pi pi-file',
      data: p,
    })),
  }]);

  selectedNode = computed<TreeNode | null>(() => {
    const url = this.currentUrl() ?? '';
    if (!url.startsWith('/projects')) return null;
    const root = this.treeOptions()[0];
    const idStr = this.projectIdParam();
    if (!idStr) return root;
    return root.children?.find((n) => n.key === idStr) ?? root;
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
            label: 'Timeline',
            icon: 'pi pi-calendar',
            routerLink: ['/projects', project.id, 'timeline'],
            ...tooltip('Timeline'),
          },
          {
            label: 'Logs',
            icon: 'pi pi-list',
            routerLink: ['/projects', project.id, 'logs'],
            ...tooltip('Logs'),
          },
          {
            label: 'Settings',
            icon: 'pi pi-cog',
            routerLink: ['/projects', project.id, 'config'],
            ...tooltip('Settings'),
          },
        ],
      }];
    }

    return [{
      items: [
        {
          label: 'Dashboard',
          icon: 'pi pi-objects-column',
          routerLink: ['/projects'],
          routerLinkActiveOptions: { exact: true },
          ...tooltip('Dashboard'),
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

  onNodeSelect(node: TreeNode) {
    if (!node) return;
    if (node.key === 'root') {
      this.router.navigateByUrl('/projects');
      return;
    }
    const projectId = Number(node.key);
    const currentId = this.activeProject()?.id;
    if (currentId) {
      const url = this.router.url;
      const prefix = `/projects/${currentId}`;
      const suffix = url.startsWith(prefix) ? url.slice(prefix.length) : '';
      this.router.navigateByUrl(`/projects/${projectId}${suffix}`);
    } else {
      this.router.navigateByUrl(`/projects/${projectId}`);
    }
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

  selectPt = computed<TreeSelectPassThrough<TreeSelect>>(() => {
    const collapsed = this.collapsed();

    const rootStyle: Record<string, string> = {};

    if (collapsed) {
      rootStyle['borderColor'] = 'transparent';
    } else {
      rootStyle['background'] = 'var(--p-surface-900)';
    }

    return {
      root: { style: rootStyle },
      ...(collapsed ? { dropdown: { style: { display: 'none' } } } : {}),
      ...(collapsed ? { label: { style: { color: 'var(--p-menu-item-icon-color)' } } } : {}),
    };
  });

}
