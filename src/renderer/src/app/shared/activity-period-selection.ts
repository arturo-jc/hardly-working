export function activityPeriodStartForDay(
  periodStart: string,
  day: Date,
): string {
  const dayStart = new Date(day.getFullYear(), day.getMonth(), day.getDate());
  return dayStart > new Date(periodStart)
    ? dayStart.toISOString()
    : periodStart;
}
