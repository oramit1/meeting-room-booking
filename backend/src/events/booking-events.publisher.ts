import { Injectable } from '@nestjs/common';
import type { Booking } from '../database/entities/booking.entity.js';

/**
 * Publishes booking changes to live clients. Callers invoke it only after the write has committed.
 * Abstract so the in-process implementation can later be swapped for Redis Pub/Sub.
 */
export abstract class BookingEventsPublisher {
  abstract bookingCreated(booking: Booking): void;
}

/** Placeholder until the SSE feature implements real publishing. */
@Injectable()
export class NoopBookingEventsPublisher extends BookingEventsPublisher {
  bookingCreated(): void {
    // Intentionally empty: implemented in the SSE feature.
  }
}
