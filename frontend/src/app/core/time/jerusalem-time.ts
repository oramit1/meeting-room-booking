export const APP_TIME_ZONE = 'Asia/Jerusalem';

const timeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: APP_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const timeWithSecondsFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: APP_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

const displayDateFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: APP_TIME_ZONE,
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: APP_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** "HH:MM" in Asia/Jerusalem, whatever the browser's time zone. */
export function formatTime(instant: string | number): string {
  return timeFormatter.format(new Date(instant));
}

/** "HH:MM:SS" in Asia/Jerusalem. */
export function formatTimeWithSeconds(instant: string | number): string {
  return timeWithSecondsFormatter.format(new Date(instant));
}

/** A readable date such as "Tue, 15 Jan 2030" in Asia/Jerusalem. */
export function formatDate(instant: string | number): string {
  return displayDateFormatter.format(new Date(instant));
}

/** The calendar date (YYYY-MM-DD) in Asia/Jerusalem at the given instant. */
export function dateInJerusalem(epochMs: number): string {
  const parts = dateFormatter.formatToParts(new Date(epochMs));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}
