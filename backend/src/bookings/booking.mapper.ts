import type { Booking } from '../database/entities/booking.entity.js';

/** What any user may see about a booking: never the booker's identity. */
export interface PublicBooking {
  id: number;
  roomId: number;
  startTime: string;
  endTime: string;
  isMine: boolean;
}

export function toPublicBooking(booking: Booking, currentUserId: number): PublicBooking {
  return {
    id: booking.id,
    roomId: booking.roomId,
    startTime: booking.startTime.toISOString(),
    endTime: booking.endTime.toISOString(),
    isMine: booking.userId === currentUserId,
  };
}
