import { Component, contentChild, forwardRef, input, TemplateRef } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  ControlValueAccessor,
  FormControl,
  NG_VALUE_ACCESSOR,
  ReactiveFormsModule,
} from '@angular/forms';
import { ListboxModule } from 'primeng/listbox';
import { PanelModule } from 'primeng/panel';

export interface FilterPanelOption<T> {
  label: string;
  value: T;
}

@Component({
  selector: 'app-filter-panel',
  standalone: true,
  imports: [NgTemplateOutlet, ReactiveFormsModule, ListboxModule, PanelModule],
  templateUrl: './filter-panel.html',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => FilterPanel),
      multi: true,
    },
  ],
})
export class FilterPanel<T = unknown> implements ControlValueAccessor {
  header = input.required<string>();
  options = input.required<FilterPanelOption<T>[]>();
  collapsed = input<boolean>(false);

  itemTemplate = contentChild<TemplateRef<{ $implicit: FilterPanelOption<T> }>>('item');

  panelDt = {
    background: '{surface.950}',
    content: { padding: '0' },
  };

  listboxDt = {
    border: { color: 'transparent' },
  };

  control = new FormControl<T[]>([], { nonNullable: true });

  private onChange: (value: T[]) => void = () => {};
  private onTouched: () => void = () => {};

  constructor() {
    this.control.valueChanges.pipe(takeUntilDestroyed()).subscribe((v) => {
      this.onChange(v);
      this.onTouched();
    });
  }

  writeValue(value: T[] | null): void {
    this.control.setValue(value ?? [], { emitEvent: false });
  }

  registerOnChange(fn: (value: T[]) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    if (isDisabled) this.control.disable({ emitEvent: false });
    else this.control.enable({ emitEvent: false });
  }
}
