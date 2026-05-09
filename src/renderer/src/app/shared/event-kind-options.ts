import type { EventKind } from '@shared/types/event';

export type EventKindOption = {
  label: string;
  value: EventKind;
  icon: string;
};

export const kindOptions: EventKindOption[] = [
  { label: 'File change', value: 'file_change', icon: 'pi pi-file-edit' },
  { label: 'Website visit', value: 'website_visit', icon: 'pi pi-globe' },
  { label: 'Commit', value: 'commit', icon: 'pi pi-github' },
];
