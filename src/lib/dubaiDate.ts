import type { DubaiDate } from '../types/hisaab';

export const DUBAI_TIMEZONE = 'Asia/Dubai';

export interface WeekRange {
  /** Monday YYYY-MM-DD in Asia/Dubai */
  start: DubaiDate;
  /** Sunday YYYY-MM-DD in Asia/Dubai */
  end: DubaiDate;
  /** Human-readable label e.g. "28 Dec – 3 Jan" */
  label: string;
}

/**
 * Returns today's calendar date (YYYY-MM-DD) in Asia/Dubai timezone.
 */
export function getTodayDubai(now: Date = new Date()): DubaiDate {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: DUBAI_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(now);
}

/**
 * Parses a YYYY-MM-DD string into a UTC Date at midnight for safe calendar arithmetic.
 */
function parseDubaiDateToUtc(dateStr: DubaiDate): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) {
    throw new Error(`Invalid DubaiDate (expected YYYY-MM-DD): ${dateStr}`);
  }
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  return new Date(Date.UTC(year, month - 1, day));
}

function formatUtcToDubaiDate(date: Date): DubaiDate {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(dateStr: DubaiDate, days: number): DubaiDate {
  const dt = parseDubaiDateToUtc(dateStr);
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatUtcToDubaiDate(dt);
}

/**
 * Returns the Monday–Sunday week range containing the given Asia/Dubai date.
 */
export function getDubaiWeekRange(dateStr: DubaiDate): WeekRange {
  const dt = parseDubaiDateToUtc(dateStr);
  // getUTCDay(): 0 = Sun, 1 = Mon, ..., 6 = Sat
  const dayOfWeek = dt.getUTCDay();
  const offsetToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;

  const start = addDays(dateStr, offsetToMonday);
  const end = addDays(start, 6);

  return {
    start,
    end,
    label: formatWeekRangeLabel(start, end),
  };
}

export function getPreviousWeekRange(weekStart: DubaiDate): WeekRange {
  return getDubaiWeekRange(addDays(weekStart, -7));
}

export function isDateInRange(
  dateStr: DubaiDate,
  start: DubaiDate,
  end: DubaiDate,
): boolean {
  return dateStr >= start && dateStr <= end;
}

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function formatShortDubaiDate(dateStr: DubaiDate): string {
  const dt = parseDubaiDateToUtc(dateStr);
  const day = dt.getUTCDate();
  const month = SHORT_MONTHS[dt.getUTCMonth()];
  return `${day} ${month}`;
}

export function formatWeekRangeLabel(
  start: DubaiDate,
  end: DubaiDate,
): string {
  return `${formatShortDubaiDate(start)} – ${formatShortDubaiDate(end)}`;
}
