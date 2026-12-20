import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin } from 'rxjs';
import { PublicBooking, Room } from '../../core/api/api.models';
import { BookingsService } from '../../core/api/bookings.service';
import { RoomsService } from '../../core/api/rooms.service';
import { dateInJerusalem, formatTime } from '../../core/time/jerusalem-time';
import { TimeService } from '../../core/time/time.service';
import { BookingForm } from './booking-form';
import { computeRoomStatus } from './room-status';

@Component({
  selector: 'app-dashboard',
  imports: [BookingForm],
  styleUrl: './dashboard.scss',
  template: `
    <h1>Rooms</h1>
    <p class="muted">{{ date() }} · times in Asia/Jerusalem</p>

    @if (loading()) {
      <p>Loading…</p>
    } @else if (loadError(); as message) {
      <p class="error" role="alert">{{ message }}</p>
      <button type="button" (click)="load()">Retry</button>
    } @else {
      @if (bookingRoomId(); as roomId) {
        <app-booking-form
          [rooms]="rooms()"
          [initialRoomId]="roomId"
          [initialDate]="date()"
          (booked)="onBooked()"
          (closed)="bookingRoomId.set(null)"
        />
      }

      <div class="rooms">
        @for (card of cards(); track card.room.id) {
          <section class="room-card" [class.occupied]="card.status.occupied">
            <h2>{{ card.room.name }}</h2>
            <p class="status">{{ card.status.occupied ? 'Occupied' : 'Free' }}</p>
            <p class="muted">{{ card.status.subtitle }}</p>
            <ul>
              @for (booking of card.bookings; track booking.id) {
                <li>
                  {{ time(booking.startTime) }}–{{ time(booking.endTime) }}
                  @if (booking.isMine) {
                    <span class="badge">Mine</span>
                  }
                </li>
              } @empty {
                <li class="muted">No bookings today</li>
              }
            </ul>
            <button type="button" (click)="bookingRoomId.set(card.room.id)">Book</button>
          </section>
        }
      </div>
    }
  `,
})
export class Dashboard {
  private readonly roomsService = inject(RoomsService);
  private readonly bookingsService = inject(BookingsService);
  private readonly timeService = inject(TimeService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly rooms = signal<Room[]>([]);
  private readonly bookings = signal<PublicBooking[]>([]);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly date = signal(dateInJerusalem(this.timeService.currentTime()));
  /** The room whose booking form is open, or null when closed. */
  protected readonly bookingRoomId = signal<number | null>(null);

  /** Re-derived whenever `now` ticks or bookings change: no server write is needed to flip a status. */
  protected readonly cards = computed(() => {
    const nowMs = this.timeService.now();
    const bookingsByRoom = new Map<number, PublicBooking[]>();
    for (const booking of this.bookings()) {
      bookingsByRoom.set(booking.roomId, [...(bookingsByRoom.get(booking.roomId) ?? []), booking]);
    }
    return this.rooms().map((room) => {
      const roomBookings = (bookingsByRoom.get(room.id) ?? []).sort(
        (a, b) => Date.parse(a.startTime) - Date.parse(b.startTime),
      );
      return { room, bookings: roomBookings, status: computeRoomStatus(roomBookings, nowMs) };
    });
  });

  protected readonly time = formatTime;

  constructor() {
    this.load();
  }

  /** One request for rooms and one for the day's bookings; grouping by room happens client-side. */
  protected load(): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.date.set(dateInJerusalem(this.timeService.currentTime()));
    forkJoin({
      rooms: this.roomsService.list(),
      bookings: this.bookingsService.listForDay(this.date()),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ rooms, bookings }) => {
          this.rooms.set(rooms.rooms);
          this.bookings.set(bookings.bookings);
          this.loading.set(false);
        },
        error: () => {
          this.loadError.set("Couldn't load rooms. Please try again.");
          this.loading.set(false);
        },
      });
  }

  protected onBooked(): void {
    this.bookingRoomId.set(null);
    this.reloadBookings();
  }

  private reloadBookings(): void {
    this.bookingsService
      .listForDay(this.date())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => this.bookings.set(response.bookings),
        error: () => this.loadError.set("Couldn't refresh bookings. Please try again."),
      });
  }
}
