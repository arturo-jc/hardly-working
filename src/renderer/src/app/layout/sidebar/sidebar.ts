import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { MenuItem, TreeNode } from 'primeng/api';
import { Store } from '@ngrx/store';
import { ButtonModule } from 'primeng/button';
import { TreeSelect, TreeSelectModule, TreeSelectPassThrough } from 'primeng/treeselect';
import { getRouterSelectors } from '@ngrx/router-store';

import { ProjectsActions } from '../../projects/projects.actions';
import { projectsFeature } from '../../projects/projects.reducer';
import { Tooltip } from 'primeng/tooltip';
import { SidebarMenu } from './sidebar-menu/sidebar-menu';

const { selectRouteParam, selectUrl } = getRouterSelectors();

@Component({
  selector: 'app-sidebar',
  imports: [
    FormsModule,
    ButtonModule,
    TreeSelectModule,
    Tooltip,
    SidebarMenu,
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
      const logsRouterLink = ['/projects', project.id, 'logs'];
      const childActiveOptions = {
        paths: 'exact' as const,
        queryParams: 'subset' as const,
        matrixParams: 'ignored' as const,
        fragment: 'ignored' as const,
      };
      return [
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
          routerLink: logsRouterLink,
          ...tooltip('Logs'),
          items: [
            {
              label: 'File Changes',
              icon: 'pi pi-file-edit',
              routerLink: logsRouterLink,
              queryParams: { kinds: 'file_change' },
              routerLinkActiveOptions: childActiveOptions,
              ...tooltip('File Changes'),
            },
            {
              label: 'Website Visits',
              icon: 'pi pi-globe',
              routerLink: logsRouterLink,
              queryParams: { kinds: 'website_visit' },
              routerLinkActiveOptions: childActiveOptions,
              ...tooltip('Website Visits'),
            },
            {
              label: 'Commits',
              icon: 'pi pi-github',
              routerLink: logsRouterLink,
              queryParams: { kinds: 'commit' },
              routerLinkActiveOptions: childActiveOptions,
              ...tooltip('Commits'),
            },
          ],
        },
        {
          label: 'Settings',
          icon: 'pi pi-cog',
          routerLink: ['/projects', project.id, 'config'],
          ...tooltip('Settings'),
        },
      ];
    }

    return [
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
    ];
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
