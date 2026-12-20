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

/** A booking as any user sees it: no booker identity. */
export interface PublicBooking {
  id: number;
  roomId: number;
  startTime: string;
  endTime: string;
  isMine: boolean;
}

export interface BookingsResponse {
  serverTime: string;
  bookings: PublicBooking[];
}

export interface CreateBookingRequest {
  roomId: number;
  startTime: string;
  endTime: string;
  idempotencyKey: string;
}

export interface CreateBookingResponse {
  serverTime: string;
  booking: PublicBooking;
}
