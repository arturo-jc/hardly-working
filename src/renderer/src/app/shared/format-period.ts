import { formatDate } from '@angular/common';

import { formatDurationCompact } from './format-duration';

type FormatPeriodRangeArgs = {
  start: string | Date;
  end: string | Date;
  durationSeconds: number;
  truncatedLeft?: boolean;
  truncatedRight?: boolean;
};

export function formatPeriodRange(args: FormatPeriodRangeArgs): string {
  const start = formatDate(args.start, 'h:mm a', 'en-US');
  const end = formatDate(args.end, 'h:mm a', 'en-US');
  const duration = formatDurationCompact(args.durationSeconds);
  const left = args.truncatedLeft ? '◂ ' : '';
  const right = args.truncatedRight ? ' ▸' : '';
  return `${left}${start} — ${end}${right} (${duration})`;
}
