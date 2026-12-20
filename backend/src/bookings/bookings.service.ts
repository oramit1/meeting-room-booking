import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ClockService } from '../common/clock.service.js';
import { Booking } from '../database/entities/booking.entity.js';
import { Room } from '../database/entities/room.entity.js';
import { BookingEventsPublisher } from '../events/booking-events.publisher.js';
import type { CreateBookingDto } from './dto/create-booking.dto.js';
import { EXCLUSION_VIOLATION, getPostgresErrorCode, UNIQUE_VIOLATION } from './postgres-error.js';

const MAX_DURATION_MS = 4 * 60 * 60 * 1000;
const BOOKING_TIME_ZONE = 'Asia/Jerusalem';

export interface CreateBookingResult {
  booking: Booking;
  /** false when an earlier request with the same idempotency key already created it. */
  created: boolean;
}

@Injectable()
export class BookingsService {
  constructor(
    @InjectRepository(Booking) private readonly bookingRepository: Repository<Booking>,
    @InjectRepository(Room) private readonly roomRepository: Repository<Room>,
    private readonly clock: ClockService,
    private readonly bookingEvents: BookingEventsPublisher,
  ) {}

  /**
   * Active bookings that overlap the given calendar day in Asia/Jerusalem, so a booking crossing
   * midnight appears on both days. Bounds are computed in SQL, which handles DST.
   */
  findActiveForDay(date: string): Promise<Booking[]> {
    return this.bookingRepository
      .createQueryBuilder('booking')
      .where('booking.status = :status', { status: 'active' })
      .andWhere(
        'booking.startTime < (CAST(:date AS date) + 1)::timestamp AT TIME ZONE :timeZone',
      )
      .andWhere('booking.endTime > CAST(:date AS date)::timestamp AT TIME ZONE :timeZone')
      .setParameters({ date, timeZone: BOOKING_TIME_ZONE })
      .orderBy('booking.startTime', 'ASC')
      .getMany();
  }

  /** Implements architecture §7 "POST /bookings", step by step. */
  async create(userId: number, request: CreateBookingDto): Promise<CreateBookingResult> {
    const startTime = new Date(request.startTime);
    const endTime = new Date(request.endTime);

    // Step 1: validate. The DB re-checks duration and overlap as the last line of defense.
    await this.assertRoomExists(request.roomId);
    this.assertValidWindow(startTime, endTime);

    // Step 2: insert. Each statement autocommits, so once this returns the booking is committed.
    try {
      const insertResult = await this.bookingRepository.insert({
        roomId: request.roomId,
        userId,
        startTime,
        endTime,
        idempotencyKey: request.idempotencyKey,
      });
      const bookingId = (insertResult.identifiers[0] as { id: number }).id;
      const booking = await this.bookingRepository.findOneByOrFail({ id: bookingId });

      // Step 3: success. Publish only after commit, and only for a newly created booking.
      this.bookingEvents.bookingCreated(booking);
      return { booking, created: true };
    } catch (error) {
      // Step 4: resolve constraint violations.
      return this.resolveInsertFailure(error, userId, request.roomId, startTime, endTime, request.idempotencyKey);
    }
  }

  private async assertRoomExists(roomId: number): Promise<void> {
    const roomExists = await this.roomRepository.existsBy({ id: roomId });
    if (!roomExists) {
      throw new NotFoundException(`Room ${roomId} not found`);
    }
  }

  private assertValidWindow(startTime: Date, endTime: Date): void {
    if (endTime.getTime() <= startTime.getTime()) {
      throw new BadRequestException('endTime must be after startTime');
    }
    if (endTime.getTime() - startTime.getTime() > MAX_DURATION_MS) {
      throw new BadRequestException('A booking cannot be longer than 4 hours');
    }
    if (startTime.getTime() < this.clock.nowTruncatedToMinute().getTime()) {
      throw new BadRequestException('A booking cannot start in the past');
    }
  }

  /**
   * Two identical concurrent requests can fail on either the unique key (23505) or the overlap
   * constraint (23P01), depending on which Postgres checks first. So for both, look for an earlier
   * booking with the same idempotency key before concluding it is a real conflict.
   */
  private async resolveInsertFailure(
    error: unknown,
    userId: number,
    roomId: number,
    startTime: Date,
    endTime: Date,
    idempotencyKey: string,
  ): Promise<CreateBookingResult> {
    const code = getPostgresErrorCode(error);
    if (code !== UNIQUE_VIOLATION && code !== EXCLUSION_VIOLATION) {
      throw error;
    }

    const existing = await this.bookingRepository.findOneBy({ userId, idempotencyKey });
    if (existing) {
      const samePayload =
        existing.roomId === roomId &&
        existing.startTime.getTime() === startTime.getTime() &&
        existing.endTime.getTime() === endTime.getTime();
      if (!samePayload) {
        throw new UnprocessableEntityException(
          'This idempotency key was already used for a different booking request',
        );
      }
      return { booking: existing, created: false };
    }

    if (code === EXCLUSION_VIOLATION) {
      // Deliberately does not reveal who holds the slot.
      throw new ConflictException('Room is already booked for part of this time');
    }
    throw error;
  }
}
