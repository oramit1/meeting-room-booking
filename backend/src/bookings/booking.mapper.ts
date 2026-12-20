import type { AuthenticatedUser } from '../auth/authenticated-user.js';
import type { Booking, BookingStatus } from '../database/entities/booking.entity.js';

/** What any user may see about a booking: never the booker's identity. */
export interface MemberBookingView {
  id: number;
  roomId: number;
  startTime: string;
  endTime: string;
  isMine: boolean;
}

/** The manager additionally sees who booked and for which company. */
export interface ManagerBookingView extends MemberBookingView {
  user: { id: number; email: string };
  company: { id: number; name: string } | null;
}

export type BookingView = MemberBookingView | ManagerBookingView;

/** One row of "My bookings". Says whether the manager cancelled it, never which manager. */
export interface MyBookingView {
  id: number;
  roomId: number;
  roomName: string;
  startTime: string;
  endTime: string;
  status: BookingStatus;
  cancelledByManager: boolean;
}

/**
 * The single place that decides what a viewer may see. For the manager, `booking.user.company`
 * must be loaded; that is a programming error otherwise, so it throws instead of leaking less.
 */
export function toBookingView(booking: Booking, viewer: AuthenticatedUser): BookingView {
  const memberView: MemberBookingView = {
    id: booking.id,
    roomId: booking.roomId,
    startTime: booking.startTime.toISOString(),
    endTime: booking.endTime.toISOString(),
    isMine: booking.userId === viewer.id,
  };
  if (viewer.role !== 'manager') {
    return memberView;
  }
  // TypeORM leaves an unloaded relation undefined at runtime, despite the declared type.
  const booker = booking.user as Booking['user'] | undefined;
  if (!booker) {
    throw new Error(`Booking ${booking.id} was loaded without its user for a manager view`);
  }
  return {
    ...memberView,
    user: { id: booker.id, email: booker.email },
    company: booker.company ? { id: booker.company.id, name: booker.company.name } : null,
  };
}

/** `booking.room` must be loaded. */
export function toMyBookingView(booking: Booking): MyBookingView {
  return {
    id: booking.id,
    roomId: booking.roomId,
    roomName: booking.room.name,
    startTime: booking.startTime.toISOString(),
    endTime: booking.endTime.toISOString(),
    status: booking.status,
    cancelledByManager:
      booking.status === 'cancelled' &&
      booking.cancelledById !== null &&
      booking.cancelledById !== booking.userId,
  };
}
