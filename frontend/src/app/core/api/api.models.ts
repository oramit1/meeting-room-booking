export type UserRole = 'member' | 'manager';

export interface AuthUser {
  id: number;
  email: string;
  role: UserRole;
  companyId: number | null;
}

export interface LoginResponse {
  token: string;
  user: AuthUser;
}

export interface Room {
  id: number;
  name: string;
}

export interface RoomsResponse {
  serverTime: string;
  rooms: Room[];
}

/**
 * A booking on the dashboard. Members never get `user` or `company`;
 * the server adds them only for the manager.
 */
export interface BookingView {
  id: number;
  roomId: number;
  startTime: string;
  endTime: string;
  isMine: boolean;
  user?: { id: number; email: string };
  company?: { id: number; name: string } | null;
}

export interface BookingsResponse {
  serverTime: string;
  bookings: BookingView[];
}

export type BookingStatus = 'active' | 'cancelled';

/** One row of "My bookings". */
export interface MyBooking {
  id: number;
  roomId: number;
  roomName: string;
  startTime: string;
  endTime: string;
  status: BookingStatus;
  cancelledByManager: boolean;
}

export interface MyBookingsResponse {
  serverTime: string;
  bookings: MyBooking[];
}

export interface CancelBookingResponse {
  serverTime: string;
  booking: BookingView;
}

export interface CreateBookingRequest {
  roomId: number;
  startTime: string;
  endTime: string;
  idempotencyKey: string;
}

export interface CreateBookingResponse {
  serverTime: string;
  booking: BookingView;
}
