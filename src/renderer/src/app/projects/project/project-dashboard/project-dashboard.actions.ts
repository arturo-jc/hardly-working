import { createActionGroup, emptyProps, props } from "@ngrx/store";

import type { ActivityPeriod } from "@shared/types/activity-period";
import type { SummaryPeriod } from "../../../shared/activity-summary";

export type DashboardPeriod = SummaryPeriod;
export type DashboardPeriodKey = Exclude<DashboardPeriod, "thisWeek">;

export const DashboardActions = createActionGroup({
  source: "Dashboard",
  events: {
    "Dashboard Entered": props<{ projectId: number }>(),
    "Dashboard Cleared": emptyProps(),

    "Fetch Period Total Triggered": props<{
      projectId: number;
      period: DashboardPeriodKey;
      start: string | null;
      end: string;
    }>(),
    "Fetch Period Total Success": props<{
      period: DashboardPeriodKey;
      totalSeconds: number;
    }>(),
    "Fetch Period Total Failure": props<{
      period: DashboardPeriodKey;
      error: string;
    }>(),

    "Fetch This Week Periods Triggered": props<{
      projectId: number;
      start: string;
      end: string;
    }>(),
    "Fetch This Week Periods Success": props<{
      periods: ActivityPeriod[];
    }>(),
    "Fetch This Week Periods Failure": props<{
      error: string;
    }>(),

    "Fetch Latest Activity Triggered": props<{ projectId: number }>(),
    "Fetch Latest Activity Success": props<{
      period: ActivityPeriod | null;
    }>(),
    "Fetch Latest Activity Failure": props<{ error: string }>(),
  },
});
