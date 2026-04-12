import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withHashLocation } from '@angular/router';
import { provideState, provideStore } from '@ngrx/store';
import { provideEffects } from '@ngrx/effects';
import { provideRouterStore, routerReducer } from '@ngrx/router-store';

import { routes } from './app.routes';
import { projectsFeature } from './features/projects/projects.reducer';
import { ProjectsEffects } from './features/projects/projects.effects';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withHashLocation()),
    provideStore({ router: routerReducer }),
    provideState(projectsFeature),
    provideRouterStore(),
    provideEffects(ProjectsEffects),
  ],
};
