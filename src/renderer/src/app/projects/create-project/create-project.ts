import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormControl, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Store } from '@ngrx/store';

import { ProjectsActions } from '../projects.actions';
import { projectsFeature } from '../projects.reducer';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';

@Component({
  selector: 'app-create-project',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    ButtonModule,
    InputTextModule,
  ],
  templateUrl: './create-project.html',
})
export class CreateProject {
  private store = inject(Store);

  name = new FormControl('', { nonNullable: true, validators: [Validators.required] });

  loading = this.store.selectSignal(projectsFeature.selectLoading);
  error = this.store.selectSignal(projectsFeature.selectError);

  onCreate() {
    if (this.name.invalid) return;
    this.store.dispatch(ProjectsActions.createTriggered({ name: this.name.value.trim() }));
  }
}
