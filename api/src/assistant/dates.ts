// Follow-up dates, worked out in code from when the message was sent, in the agent's timezone.
// The model only says what the lead asked for ("tomorrow", "after the weekend"); it never does date math.

export const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;
export type Weekday = (typeof WEEKDAYS)[number];

/** When the lead wants to hear back, as the model read it from the message. */
export type FollowUpWhen =
  | { kind: 'none' } // the lead gave no timing
  | { kind: 'today'; time?: string }
  | { kind: 'tomorrow'; time?: string }
  | { kind: 'in_days'; days: number; time?: string }
  | { kind: 'weekday'; weekday: Weekday; time?: string } // the next one after the day the message was sent
  | { kind: 'after_weekend'; time?: string } // UAE weekend is Saturday and Sunday: the Monday after it
  | { kind: 'next_week'; time?: string } // the Monday of the next week
  | { kind: 'date'; date: string; time?: string } // an explicit calendar date, YYYY-MM-DD
  | { kind: 'unclear'; reason: string };

export interface ResolvedFollowUp {
  /** ISO 8601 with the timezone's offset, e.g. "2026-10-16T10:00:00+04:00"; null when there is no date. */
  dueAt: string | null;
  /** Why the date is unclear, when it is. */
  needsClarification: string | null;
}

/** The hour a follow-up is due when the lead named a day but no time. */
export const DEFAULT_FOLLOW_UP_TIME = '10:00';

interface LocalDate {
  year: number;
  month: number; // 1-12
  day: number;
}

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** The calendar date and weekday of an instant in a timezone. Never uses the server's timezone. */
export function localDateIn(instant: Date, timeZone: string): LocalDate & { weekday: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((part) => part.type === type)!.value);
  const date = { year: get('year'), month: get('month'), day: get('day') };
  return { ...date, weekday: new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay() };
}

function addDays(date: LocalDate, days: number): LocalDate {
  const shifted = new Date(Date.UTC(date.year, date.month - 1, date.day + days));
  return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1, day: shifted.getUTCDate() };
}

/** Minutes the timezone is ahead of UTC at an instant (+240 for Asia/Dubai). */
export function offsetMinutes(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((part) => part.type === type)!.value);
  const wallClockAsUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return Math.round((wallClockAsUtc - Math.floor(instant.getTime() / 1000) * 1000) / 60_000);
}

function pad(value: number, length = 2): string {
  return String(Math.abs(value)).padStart(length, '0');
}

/** "2026-10-16T10:00:00+04:00" for a wall-clock time on a date in a timezone. */
export function formatLocal(date: LocalDate, time: string, timeZone: string): string {
  const [, hours, minutes] = TIME.exec(time)!;
  const wallClockAsUtc = Date.UTC(date.year, date.month - 1, date.day, Number(hours), Number(minutes));
  // The offset at the guessed instant, then once more at the corrected one (matters only around DST changes).
  let offset = offsetMinutes(new Date(wallClockAsUtc), timeZone);
  offset = offsetMinutes(new Date(wallClockAsUtc - offset * 60_000), timeZone);
  const sign = offset >= 0 ? '+' : '-';
  return (
    `${pad(date.year, 4)}-${pad(date.month)}-${pad(date.day)}T${hours}:${minutes}:00` +
    `${sign}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`
  );
}

function unclear(reason: string): ResolvedFollowUp {
  return { dueAt: null, needsClarification: reason };
}

/**
 * Turns what the lead asked for into a due date. Everything is relative to when the message was SENT,
 * in the agent's timezone: "tomorrow" is the calendar day after that, whenever Sara reads it.
 */
export function resolveFollowUp(sentAt: Date, timeZone: string, when: FollowUpWhen): ResolvedFollowUp {
  if (when.kind === 'none') return { dueAt: null, needsClarification: null };
  if (when.kind === 'unclear') return unclear(when.reason.trim() || 'The lead did not say clearly when to follow up.');

  const time = when.time ?? DEFAULT_FOLLOW_UP_TIME;
  if (!TIME.test(time)) return unclear(`The time "${time}" could not be read.`);

  const sent = localDateIn(sentAt, timeZone);
  let due: LocalDate;
  switch (when.kind) {
    case 'today':
      due = sent;
      break;
    case 'tomorrow':
      due = addDays(sent, 1);
      break;
    case 'in_days':
      if (!Number.isInteger(when.days) || when.days < 0 || when.days > 365) {
        return unclear(`"In ${when.days} days" is not a usable delay.`);
      }
      due = addDays(sent, when.days);
      break;
    case 'weekday': {
      const target = WEEKDAYS.indexOf(when.weekday);
      if (target < 0) return unclear(`"${when.weekday}" is not a weekday.`);
      // Strictly after the day the message was sent: "Thursday" said on a Thursday means next week's.
      due = addDays(sent, ((target - sent.weekday + 6) % 7) + 1);
      break;
    }
    case 'after_weekend':
    case 'next_week':
      // The UAE weekend is Saturday and Sunday, so both mean the first Monday after the day the message was sent.
      due = addDays(sent, ((1 - sent.weekday + 6) % 7) + 1);
      break;
    case 'date': {
      const match = DATE.exec(when.date);
      if (!match) return unclear(`The date "${when.date}" could not be read.`);
      due = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
      const check = new Date(Date.UTC(due.year, due.month - 1, due.day));
      if (check.getUTCMonth() !== due.month - 1 || check.getUTCDate() !== due.day) {
        return unclear(`The date "${when.date}" does not exist.`);
      }
      if (Date.UTC(due.year, due.month - 1, due.day) < Date.UTC(sent.year, sent.month - 1, sent.day)) {
        return unclear(`The date ${when.date} is before the message was sent.`);
      }
      break;
    }
  }
  return { dueAt: formatLocal(due, time, timeZone), needsClarification: null };
}
