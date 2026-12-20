import { Module } from '@nestjs/common';
import { BookingEventsPublisher, NoopBookingEventsPublisher } from './booking-events.publisher.js';

@Module({
  providers: [{ provide: BookingEventsPublisher, useClass: NoopBookingEventsPublisher }],
  exports: [BookingEventsPublisher],
})
export class EventsModule {}
