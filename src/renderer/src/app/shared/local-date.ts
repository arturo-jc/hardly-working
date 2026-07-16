export function startOfLocalDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function startOfLocalWeek(d: Date): Date {
  const r = startOfLocalDay(d);
  const day = r.getDay();
  const offset = day === 0 ? -6 : 1 - day;
  r.setDate(r.getDate() + offset);
  return r;
}

function startOfLocalMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

export function formatLocalDate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function activityWindows(now = new Date()): {
  end: string;
  weekStart: string;
  monthStart: string;
} {
  return {
    end: now.toISOString(),
    weekStart: startOfLocalWeek(now).toISOString(),
    monthStart: startOfLocalMonth(now).toISOString(),
  };
}
