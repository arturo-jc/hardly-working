import { Component, ElementRef, input, model, output, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SelectModule } from 'primeng/select';
import { InputTextModule } from 'primeng/inputtext';
import { InputGroupModule } from 'primeng/inputgroup';

export interface SelectInputGroupOption<T> {
  label: string;
  value: T;
}

@Component({
  selector: 'app-select-input-group',
  standalone: true,
  imports: [FormsModule, SelectModule, InputTextModule, InputGroupModule],
  templateUrl: './select-input-group.html',
  host: { class: 'block' },
})
export class SelectInputGroup<T = unknown> {
  options = input.required<SelectInputGroupOption<T>[]>();
  selectValue = model.required<T>();
  textValue = model.required<string>();
  placeholder = input<string>('');
  size = input<'small' | 'large' | undefined>('small');
  disabled = input<boolean>(false);

  enter = output<void>();

  private textInputRef = viewChild<ElementRef<HTMLInputElement>>('textInput');

  focus() {
    this.textInputRef()?.nativeElement.focus();
  }
}
