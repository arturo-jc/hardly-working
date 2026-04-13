import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { MenuItem } from 'primeng/api';
import { Menu } from 'primeng/menu';
import { Store } from '@ngrx/store';

import { ProjectsActions } from './projects/projects.actions';
import { projectsFeature } from './projects/projects.reducer';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, Menu],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnInit {
  private store = inject(Store);

  projects = this.store.selectSignal(projectsFeature.selectList);
  loading = this.store.selectSignal(projectsFeature.selectLoading);
  sidebarCollapsed = signal(false);

  menuItems = computed<MenuItem[]>(() => {
    const collapsed = this.sidebarCollapsed();

    const navItems: MenuItem[] = [
      {
        label: collapsed ? undefined : 'Projects',
        icon: 'pi pi-folder',
        routerLink: ['/projects'],
        routerLinkActiveOptions: { exact: true },
      },
      {
        label: collapsed ? undefined : 'New project',
        icon: 'pi pi-plus',
        routerLink: ['/projects', 'new'],
      },
    ];

    const projectList = this.projects();
    if (projectList.length > 0) {
      navItems.push({ separator: true });
      for (const project of projectList) {
        navItems.push({
          label: collapsed ? undefined : project.name,
          icon: 'pi pi-file',
          routerLink: ['/projects', project.id, 'config'],
        });
      }
    }

    return [{ items: navItems }];
  });

  ngOnInit() {
    this.store.dispatch(ProjectsActions.loadList());
  }

  toggleSidebar() {
    this.sidebarCollapsed.update((isCollapsed) => !isCollapsed);
  }
}
