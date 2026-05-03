import { createActionGroup, emptyProps, props } from '@ngrx/store';

export type DashboardPeriodKey = 'thisMonth' | 'thisWeek' | 'lifetime';

export const DashboardActions = createActionGroup({
  source: 'Dashboard',
  events: {
    'Dashboard Entered': props<{ projectId: number }>(),
    'Dashboard Cleared': emptyProps(),

    'Fetch Period Total Triggered': props<{
      projectId: number;
      period: DashboardPeriodKey;
      start: string | null;
      end: string;
    }>(),
    'Fetch Period Total Success': props<{
      period: DashboardPeriodKey;
      totalSeconds: number;
    }>(),
    'Fetch Period Total Failure': props<{
      period: DashboardPeriodKey;
      error: string;
    }>(),
  },
});
