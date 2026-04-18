import { Component, OnInit, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Store } from '@ngrx/store';

import { AppActions } from './app.actions';
import { ProjectsActions } from './projects/projects.actions';
import { CreateProject } from './projects/create-project/create-project';
import { Sidebar } from './layout/sidebar/sidebar';

@Component({
  selector: 'app-root',
  imports: [
    RouterOutlet,
    CreateProject,
    Sidebar,
  ],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnInit {
  private store = inject(Store);

  ngOnInit() {
    this.store.dispatch(ProjectsActions.fetchProjectsTriggered());
    this.store.dispatch(AppActions.fetchBrowserProfilesTriggered());
  }
}
