import { Component, forwardRef, signal } from '@angular/core';
import { FormsModule, ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import {
  AutoComplete,
  AutoCompleteModule,
} from 'primeng/autocomplete';
import { PanelModule } from 'primeng/panel';
import { PanelDesignTokens } from '@primeuix/themes/types/panel';

import type { FilePathFilter } from '@shared/types/filters';

@Component({
  selector: 'app-filepath-filter-panel',
  standalone: true,
  imports: [FormsModule, AutoCompleteModule, PanelModule],
  templateUrl: './filepath-filter-panel.html',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => FilepathFilterPanel),
      multi: true,
    },
  ],
})
export class FilepathFilterPanel implements ControlValueAccessor {
  include = signal<string[]>([]);
  exclude = signal<string[]>([]);
  disabled = signal(false);
  noSuggestions: string[] = [];

  panelDt: PanelDesignTokens = {
    root: {
      background: '{surface.950}',
    },
    toggleableHeader: {
      padding: '.25rem .75rem',
    },
    content: {
      padding: '.5rem .75rem .75rem .75rem',
    },
  };

  private onChange: (value: FilePathFilter) => void = () => {};
  private onTouched: () => void = () => {};

  writeValue(value: FilePathFilter | null): void {
    this.include.set(value?.include ?? []);
    this.exclude.set(value?.exclude ?? []);
  }

  registerOnChange(fn: (value: FilePathFilter) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled.set(isDisabled);
  }

  setInclude(value: string[]) {
    this.include.set(value);
    this.emit();
  }

  setExclude(value: string[]) {
    this.exclude.set(value);
    this.emit();
  }

  onInputKeydown(
    event: KeyboardEvent,
    autoComplete: AutoComplete,
    kind: 'include' | 'exclude',
  ) {
    if (event.key === 'Enter' || event.key === 'NumpadEnter' || event.key === ',') {
      if (autoComplete.focusedOptionIndex && autoComplete.focusedOptionIndex() !== -1) {
        return;
      }

      const input = event.target as HTMLInputElement | null;
      const raw = input?.value ?? '';
      const value = raw.trim().replace(/,+$/, '').trim();
      if (!value) {
        if (event.key === ',') event.preventDefault();
        return;
      }

      event.preventDefault();
      this.commit(kind, value);
      if (input) input.value = '';
      autoComplete.hide();
    }
  }

  onBlur(event: Event, kind: 'include' | 'exclude') {
    const target = event.target as HTMLInputElement | null;
    const raw = target?.value ?? '';
    const value = raw.trim();
    if (!value) return;
    this.commit(kind, value);
    if (target) target.value = '';
  }

  private commit(kind: 'include' | 'exclude', pattern: string) {
    const list = kind === 'include' ? this.include() : this.exclude();
    if (list.includes(pattern)) return;
    const next = [...list, pattern];
    if (kind === 'include') this.include.set(next);
    else this.exclude.set(next);
    this.emit();
  }

  private emit() {
    this.onChange({
      include: this.include(),
      exclude: this.exclude(),
    });
    this.onTouched();
  }
}
