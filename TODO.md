# TODO

## Dashboard

- **Weekly hours chart: stale week boundary.** The chart's day buckets are computed
  via `startOfLocalWeek(new Date())` inside `selectWeeklyHoursBuckets`, while the
  underlying `thisWeek.periods` is fetched once on `dashboardEntered`. If the
  dashboard is left open across the Sun→Mon boundary without re-entering the
  route, the bars get relabelled to the new week while still holding the prior
  week's data. Same staleness model the rest of the dashboard has. Fix options:
  re-fire `dashboardEntered` on a timer / on visibility change, or record the
  `weekStart` ISO in `fetchThisWeekPeriodsSuccess` and key the bucket selector
  off it instead of `new Date()`.
