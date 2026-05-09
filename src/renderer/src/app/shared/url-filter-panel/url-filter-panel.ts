import { Component, forwardRef, signal, viewChild } from '@angular/core';
import {
  ControlValueAccessor,
  FormsModule,
  NG_VALUE_ACCESSOR,
} from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { PanelModule } from 'primeng/panel';
import { PanelDesignTokens } from '@primeuix/themes/types/panel';

import type { UrlMatchType, UrlRuleInput } from '@shared/types/project';
import { SelectInputGroup } from '../select-input-group/select-input-group';

const MATCH_TYPE_OPTIONS: { label: string; value: UrlMatchType }[] = [
  { label: 'contains', value: 'contains' },
  { label: 'exact', value: 'exact' },
  { label: 'prefix', value: 'prefix' },
  { label: 'domain', value: 'domain' },
  { label: 'regex', value: 'regex' },
];

const EMPTY_DRAFT: UrlRuleInput = { pattern: '', matchType: 'contains' };

@Component({
  selector: 'app-url-filter-panel',
  standalone: true,
  imports: [FormsModule, ButtonModule, PanelModule, SelectInputGroup],
  templateUrl: './url-filter-panel.html',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => UrlFilterPanel),
      multi: true,
    },
  ],
})
export class UrlFilterPanel implements ControlValueAccessor {
  readonly matchTypeOptions = MATCH_TYPE_OPTIONS;

  rules = signal<UrlRuleInput[]>([]);
  draft = signal<UrlRuleInput>(EMPTY_DRAFT);
  disabled = signal(false);

  addGroup = viewChild<SelectInputGroup<UrlMatchType>>('addGroup');

  panelDt: PanelDesignTokens = {
    root: { background: '{surface.950}' },
    toggleableHeader: { padding: '.25rem .75rem' },
    content: { padding: '.5rem .75rem .75rem .75rem' },
  };

  private onChange: (value: UrlRuleInput[]) => void = () => {};
  private onTouched: () => void = () => {};

  writeValue(value: UrlRuleInput[] | null): void {
    this.rules.set(value ?? []);
  }

  registerOnChange(fn: (value: UrlRuleInput[]) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled.set(isDisabled);
  }

  setDraftPattern(value: string) {
    this.draft.update((d) => ({ ...d, pattern: value }));
  }

  setDraftMatchType(value: UrlMatchType) {
    this.draft.update((d) => ({ ...d, matchType: value }));
  }

  canCommitDraft(): boolean {
    return !this.disabled() && this.draft().pattern.trim().length > 0;
  }

  commitDraft() {
    if (!this.canCommitDraft()) return;
    const d = this.draft();
    const pattern = d.pattern.trim();
    this.rules.update((list) => [
      { pattern, matchType: d.matchType },
      ...list,
    ]);
    this.draft.set({ pattern: '', matchType: d.matchType });
    this.emit();
    this.addGroup()?.focus();
  }

  removeRule(index: number) {
    this.rules.update((list) => list.filter((_, i) => i !== index));
    this.emit();
  }

  setRulePattern(index: number, value: string) {
    this.rules.update((list) =>
      list.map((r, i) => (i === index ? { ...r, pattern: value } : r)),
    );
    this.emit();
  }

  setRuleMatchType(index: number, value: UrlMatchType) {
    this.rules.update((list) =>
      list.map((r, i) => (i === index ? { ...r, matchType: value } : r)),
    );
    this.emit();
  }

  private emit() {
    const active = this.rules().filter((r) => r.pattern.trim().length > 0);
    this.onChange(active);
    this.onTouched();
  }
}
