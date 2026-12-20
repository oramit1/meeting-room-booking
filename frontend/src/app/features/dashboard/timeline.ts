import { dateInJerusalem, minutesOfDayInJerusalem } from '../../core/time/jerusalem-time';

export const DEFAULT_TIMELINE_START_MINUTES = 7 * 60;
export const DEFAULT_TIMELINE_END_MINUTES = 21 * 60;
const MINUTES_PER_DAY = 24 * 60;

export interface TimelineInput<T> {
  booking: T;
  startTime: string;
  endTime: string;
}

export interface TimelineSegment<T> {
  booking: T;
  /** Position within the visible range, in percent. */
  leftPercent: number;
  widthPercent: number;
}

export interface Timeline<T> {
  startMinutes: number;
  endMinutes: number;
  segments: TimelineSegment<T>[];
  /** null when "now" is not on this day or outside the visible range. */
  nowPercent: number | null;
}

/**
 * Lays out a day (Asia/Jerusalem wall clock) from 07:00 to 21:00, widened to whole hours when a
 * booking falls outside. Bookings crossing midnight are clipped to the day.
 */
export function computeTimeline<T>(
  items: readonly TimelineInput<T>[],
  day: string,
  nowMs: number,
): Timeline<T> {
  const clipped = items.map((item) => ({
    booking: item.booking,
    start: minutesWithinDay(Date.parse(item.startTime), day),
    end: minutesWithinDay(Date.parse(item.endTime), day),
  }));

  let startMinutes = DEFAULT_TIMELINE_START_MINUTES;
  let endMinutes = DEFAULT_TIMELINE_END_MINUTES;
  for (const item of clipped) {
    startMinutes = Math.min(startMinutes, Math.floor(item.start / 60) * 60);
    endMinutes = Math.max(endMinutes, Math.ceil(item.end / 60) * 60);
  }
  const span = endMinutes - startMinutes;
  const toPercent = (minutes: number) => ((minutes - startMinutes) / span) * 100;

  const segments = clipped
    .filter((item) => item.end > item.start)
    .map((item) => ({
      booking: item.booking,
      leftPercent: toPercent(item.start),
      widthPercent: toPercent(item.end) - toPercent(item.start),
    }));

  const nowMinutes = dateInJerusalem(nowMs) === day ? minutesOfDayInJerusalem(nowMs) : null;
  const nowPercent =
    nowMinutes !== null && nowMinutes >= startMinutes && nowMinutes <= endMinutes ? toPercent(nowMinutes) : null;

  return { startMinutes, endMinutes, segments, nowPercent };
}

/** Wall-clock minutes of an instant on `day`: 0 if it is on an earlier day, 1440 if later. */
function minutesWithinDay(epochMs: number, day: string): number {
  const instantDay = dateInJerusalem(epochMs);
  if (instantDay < day) {
    return 0;
  }
  if (instantDay > day) {
    return MINUTES_PER_DAY;
  }
  return minutesOfDayInJerusalem(epochMs);
}

/** "07:00" for 420. */
export function formatMinutes(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60) % 24;
  return `${String(hours).padStart(2, '0')}:${String(totalMinutes % 60).padStart(2, '0')}`;
}
