import { Component, effect, inject } from '@angular/core';
import { ReactiveFormsModule, FormControl, Validators } from '@angular/forms';
import { Store } from '@ngrx/store';
import { DialogModule } from 'primeng/dialog';

import { ProjectsActions } from '../projects.actions';
import { projectsFeature } from '../projects.reducer';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';

@Component({
  selector: 'app-create-project',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    DialogModule,
    ButtonModule,
    InputTextModule,
  ],
  templateUrl: './create-project.html',
})
export class CreateProject {
  private store = inject(Store);

  name = new FormControl('', { nonNullable: true, validators: [Validators.required] });

  visible = this.store.selectSignal(projectsFeature.selectCreateDialogOpen);
  loading = this.store.selectSignal(projectsFeature.selectLoading);
  error = this.store.selectSignal(projectsFeature.selectError);

  constructor() {
    effect(() => {
      if (this.visible()) {
        this.name.reset();
      }
    });
  }

  onVisibleChange(visible: boolean) {
    if (!visible) {
      this.store.dispatch(ProjectsActions.createDialogClosed());
    }
  }

  onCreate() {
    if (this.name.invalid) return;
    this.store.dispatch(ProjectsActions.createTriggered({ name: this.name.value.trim() }));
  }
}
