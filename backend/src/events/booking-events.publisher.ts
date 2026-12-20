import { Injectable } from '@nestjs/common';
import type { Booking } from '../database/entities/booking.entity.js';

/**
 * Publishes booking changes to live clients. Callers invoke it only after the write has committed,
 * and only for real changes (not idempotent replays). The dashboard currently polls instead of
 * using SSE; implementing this interface plus an @Sse() endpoint replaces polling without touching
 * booking logic. Abstract so it can later be backed by Redis Pub/Sub for several API instances.
 */
export abstract class BookingEventsPublisher {
  abstract bookingCreated(booking: Booking): void;
  abstract bookingCancelled(booking: Booking): void;
}

/** Placeholder while the dashboard uses polling. */
@Injectable()
export class NoopBookingEventsPublisher extends BookingEventsPublisher {
  bookingCreated(): void {
    // Intentionally empty: see BookingEventsPublisher.
  }

  bookingCancelled(): void {
    // Intentionally empty: see BookingEventsPublisher.
  }
}
