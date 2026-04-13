import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withHashLocation } from '@angular/router';
import { provideState, provideStore } from '@ngrx/store';
import { provideEffects } from '@ngrx/effects';
import { provideRouterStore, routerReducer } from '@ngrx/router-store';

import { routes } from './app.routes';
import { projectsFeature } from './projects/projects.reducer';
import * as projectsEffects from './projects/projects.effects';
import { providePrimeNG } from 'primeng/config';
import Aura from '@primeuix/themes/aura';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    providePrimeNG({
      theme: { preset: Aura, },
    }),
    provideRouter(routes, withHashLocation()),
    provideStore({ router: routerReducer }),
    provideState(projectsFeature),
    provideRouterStore(),
    provideEffects(projectsEffects),
  ],
};
