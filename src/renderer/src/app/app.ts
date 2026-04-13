import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { MenuItem } from 'primeng/api';
import { Store } from '@ngrx/store';

import { ProjectsActions } from './projects/projects.actions';
import { projectsFeature } from './projects/projects.reducer';
import { CreateProject } from './projects/create-project/create-project';
import { Menu, MenuModule, MenuPassThrough } from 'primeng/menu';
import { ButtonModule } from 'primeng/button';

@Component({
  selector: 'app-root',
  imports: [
    RouterOutlet,
    MenuModule,
    ButtonModule,
    CreateProject,
  ],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnInit {
  private store = inject(Store);
  projects = this.store.selectSignal(projectsFeature.selectList);
  loading = this.store.selectSignal(projectsFeature.selectLoading);
  sidebarCollapsed = signal(false);

  menuItems = computed<MenuItem[]>(() => {

    const navItems: MenuItem[] = [
      {
        label: 'Projects',
        icon: 'pi pi-folder',
        routerLink: ['/projects'],
        routerLinkActiveOptions: { exact: true },
      },
      {
        label: 'New Project',
        icon: 'pi pi-plus',
        command: () => this.store.dispatch(ProjectsActions.createDialogOpened()),
      },
    ];

    const projectList = this.projects();
    if (projectList.length > 0) {
      navItems.push({ separator: true });
      for (const project of projectList) {
        navItems.push({
          label: project.name,
          icon: 'pi pi-file',
          routerLink: ['/projects', project.id, 'config'],
        });
      }
    }

    return [{ items: navItems }];
  });

  ngOnInit() {
    this.store.dispatch(ProjectsActions.fetchProjectsTriggered());
  }

  toggleSidebar() {
    this.sidebarCollapsed.update((isCollapsed) => !isCollapsed);
  }

  pt = computed<MenuPassThrough<Menu>>(() => {

    const collapsed = this.sidebarCollapsed();

    return {
      root: {
        className: 'border-0',
      },
      itemLabel: {
        className: collapsed ? 'opacity-0 whitespace-nowrap overflow-hidden transition-opacity duration-150' : 'whitespace-nowrap overflow-hidden transition-opacity duration-150',
      },
    };
  });
}
