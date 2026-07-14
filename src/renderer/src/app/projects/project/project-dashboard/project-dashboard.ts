import { Component, computed, inject } from "@angular/core";
import { RouterLink } from "@angular/router";
import { Store } from "@ngrx/store";

import {
  dashboardFeature,
  selectThisWeekSummary,
  selectWeeklyHoursBuckets,
} from "./project-dashboard.reducer";
import { projectFeature } from "../project.reducer";
import { PeriodSummaryCard } from "../../../shared/period-summary-card/period-summary-card";
import { WeeklyHoursChart } from "./weekly-hours-chart/weekly-hours-chart";
import { ActivityHeatMap } from "./activity-heatmap/activity-heatmap";
import { ProjectBreadcrumb } from "../../../shared/project-breadcrumb/project-breadcrumb";
import { revenueFromSeconds } from "../../../shared/format-revenue";
import type { PeriodSlice } from "../../../shared/activity-summary";
import { ActivityTimeline } from "../../../shared/activity-timeline/activity-timeline";
import {
  coalesceActivityEvents,
  type ActivityRow,
} from "../../../shared/activity-timeline/activity-rows";
import { activityPeriodStartForDay } from "../../../shared/activity-period-selection";

@Component({
  selector: "app-project-dashboard",
  standalone: true,
  imports: [
    PeriodSummaryCard,
    WeeklyHoursChart,
    ActivityHeatMap,
    ProjectBreadcrumb,
    ActivityTimeline,
    RouterLink,
  ],
  templateUrl: "./project-dashboard.html",
})
export class ProjectDashboard {
  private store = inject(Store);
  projectId = this.store.selectSignal(projectFeature.selectId);

  thisMonth = this.store.selectSignal(dashboardFeature.selectThisMonth);
  thisWeek = this.store.selectSignal(selectThisWeekSummary);
  lifetime = this.store.selectSignal(dashboardFeature.selectLifetime);

  weeklyHoursBuckets = this.store.selectSignal(selectWeeklyHoursBuckets);
  thisWeekSlice = this.store.selectSignal(dashboardFeature.selectThisWeek);
  latestActivity = this.store.selectSignal(
    dashboardFeature.selectLatestActivity,
  );

  latestActivityRows = computed<ActivityRow[]>(() => {
    const events = this.latestActivity().period?.events ?? [];
    return coalesceActivityEvents(events).slice(-5);
  });

  latestActivityDate = computed(() => {
    const period = this.latestActivity().period;
    const events = period?.events ?? [];
    const time = events.at(-1)?.time;
    if (!time || !period) return null;

    const date = new Date(time);
    return {
      label: new Intl.DateTimeFormat("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
      }).format(date),
      query: formatLocalDate(date),
      periodStart: activityPeriodStartForDay(period.start, date),
    };
  });

  private hourlyRateCents = this.store.selectSignal(
    projectFeature.selectHourlyRateCents,
  );
  currencyCode = this.store.selectSignal(projectFeature.selectCurrencyCode);

  thisMonthRevenue = computed<number | null>(() =>
    this.revenueOf(this.thisMonth()),
  );
  thisWeekRevenue = computed<number | null>(() =>
    this.revenueOf(this.thisWeek()),
  );
  lifetimeRevenue = computed<number | null>(() =>
    this.revenueOf(this.lifetime()),
  );

  private revenueOf(slice: PeriodSlice): number | null {
    if (slice.totalSeconds === null) return null;
    return revenueFromSeconds(slice.totalSeconds, this.hourlyRateCents() ?? 0);
  }
}

function formatLocalDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
