import { PublicBooking } from '../../core/api/api.models';
import { formatTime } from '../../core/time/jerusalem-time';

export interface RoomStatus {
  occupied: boolean;
  subtitle: string;
}

type TimedBooking = Pick<PublicBooking, 'startTime' | 'endTime'>;

/**
 * Derives a room's status from its bookings and the (server-corrected) current time.
 * Occupied when a booking has start ≤ now < end, matching the '[)' range in the database.
 */
export function computeRoomStatus(bookings: readonly TimedBooking[], nowMs: number): RoomStatus {
  const sorted = [...bookings]
    .map((booking) => ({ start: Date.parse(booking.startTime), end: Date.parse(booking.endTime) }))
    .sort((a, b) => a.start - b.start);

  const currentIndex = sorted.findIndex((booking) => booking.start <= nowMs && nowMs < booking.end);
  if (currentIndex !== -1) {
    // Back-to-back bookings keep the room occupied, so report when it actually frees up.
    let occupiedUntil = sorted[currentIndex].end;
    for (const booking of sorted.slice(currentIndex + 1)) {
      if (booking.start > occupiedUntil) {
        break;
      }
      occupiedUntil = Math.max(occupiedUntil, booking.end);
    }
    return { occupied: true, subtitle: `Occupied until ${formatTime(occupiedUntil)}` };
  }

  const next = sorted.find((booking) => booking.start > nowMs);
  return {
    occupied: false,
    subtitle: next ? `Free until ${formatTime(next.start)}` : 'Free for the rest of the day',
  };
}
