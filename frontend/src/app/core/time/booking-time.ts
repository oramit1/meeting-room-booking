import { dateInJerusalem, minutesOfDayInJerusalem } from './jerusalem-time';

const QUARTER_HOUR_MINUTES = 15;
const MINUTES_PER_DAY = 24 * 60;

/** "1h 30m", "45m", "2h". */
export function formatDuration(durationMs: number): string {
  const totalMinutes = Math.max(0, Math.round(durationMs / 60_000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) {
    return `${minutes}m`;
  }
  return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`;
}

export interface WallClockSlot {
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM */
  startTime: string;
  /** HH:MM */
  endTime: string;
}

/**
 * Booking form defaults: start at the next quarter hour after `nowMs` (Asia/Jerusalem wall
 * clock), end one hour later. A slot that would cross midnight starts at 00:00 the next day.
 * A UI convenience only; the server decides whether the slot is bookable.
 */
export function defaultBookingSlot(nowMs: number): WallClockSlot {
  const nowMinutes = minutesOfDayInJerusalem(nowMs);
  let startMinutes = Math.floor(nowMinutes / QUARTER_HOUR_MINUTES + 1) * QUARTER_HOUR_MINUTES;
  let date = dateInJerusalem(nowMs);
  // The form books within one day, so a slot past 23:00 moves to tomorrow morning.
  if (startMinutes + 60 > MINUTES_PER_DAY - 1) {
    startMinutes = 0;
    date = dateInJerusalem(nowMs + MINUTES_PER_DAY * 60_000);
  }
  return { date, startTime: toClock(startMinutes), endTime: toClock(startMinutes + 60) };
}

function toClock(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}
