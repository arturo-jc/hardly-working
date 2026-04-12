import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Store } from '@ngrx/store';

import { ProjectsActions } from './projects/projects.actions';
import { projectsFeature } from './projects/projects.reducer';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnInit {
  private store = inject(Store);

  projects = this.store.selectSignal(projectsFeature.selectList);
  loading = this.store.selectSignal(projectsFeature.selectLoading);
  sidebarCollapsed = signal(false);

  ngOnInit() {
    this.store.dispatch(ProjectsActions.loadList());
  }

  toggleSidebar() {
    this.sidebarCollapsed.update((isCollapsed) => !isCollapsed);
  }
}
