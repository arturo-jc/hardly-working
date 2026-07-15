import {
  Component,
  computed,
  contentChild,
  forwardRef,
  input,
  TemplateRef,
} from '@angular/core';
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
import { PanelDesignTokens } from '@primeuix/themes/types/panel';
import { PanelPassThrough } from 'primeng/types/panel';
import { ListboxDesignTokens } from '@primeuix/themes/types/listbox';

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
  emptyMessage = input<string>('');

  showFilter = computed(() => this.options().length >= 10);

  itemTemplate = contentChild<TemplateRef<{ $implicit: FilterPanelOption<T> }>>('item');

  // p-panel animates collapse with `display: grid; grid-template-rows: 0fr|1fr`.
  // The implicit column is auto-sized, so nowrap option labels widen it past the
  // panel and defeat `truncate` inside the listbox. minmax(0, 1fr) pins the
  // column to the panel width (and disables the grid item's auto minimum size),
  // letting the projected min-w-0/truncate chain actually clamp.
  panelPt: PanelPassThrough = {
    contentContainer: {
      style: { gridTemplateColumns: 'minmax(0, 1fr)' },
    },
  };

  panelDt: PanelDesignTokens = {
    root: {
      background: '{surface.950}',
    },
    toggleableHeader: {
      padding: '.25rem .75rem',
    },
    content: {
      padding: '0',
    },
  };

  listboxDt: ListboxDesignTokens = {
    root: {
      borderColor: 'transparent',
    },
    list: {
      header: {
        padding: '.25rem .75rem',
      },
    },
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
