import { Component, DOCUMENT, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, forkJoin } from 'rxjs';
import { BookingView, Room } from '../../core/api/api.models';
import { BookingsService } from '../../core/api/bookings.service';
import { readServerMessage } from '../../core/api/http-error';
import { RoomsService } from '../../core/api/rooms.service';
import { AuthService } from '../../core/auth/auth.service';
import { dateInJerusalem, formatTime, formatTimeWithSeconds } from '../../core/time/jerusalem-time';
import { TimeService } from '../../core/time/time.service';
import { BookingForm } from './booking-form';
import { computeRoomStatus } from './room-status';

/** Live updates use polling instead of SSE (see README, "Real-time updates: polling instead of SSE"). */
export const POLL_INTERVAL_MS = 10_000;

@Component({
  selector: 'app-dashboard',
  imports: [BookingForm],
  styleUrl: './dashboard.scss',
  template: `
    <h1>Rooms</h1>
    <p class="muted">
      {{ date() }} · times in Asia/Jerusalem
      @if (lastUpdated(); as updated) {
        · Last updated {{ updated }}
      }
      @if (refreshFailed()) {
        <span class="error">· Couldn't refresh</span>
      }
    </p>

    @if (loading()) {
      <p>Loading…</p>
    } @else if (loadError(); as message) {
      <p class="error" role="alert">{{ message }}</p>
      <button type="button" (click)="load()">Retry</button>
    } @else {
      @if (actionError(); as message) {
        <p class="error" role="alert">{{ message }}</p>
      }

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
                  @if (booking.user) {
                    <span class="booker">
                      {{ booking.user.email }}{{ booking.company ? ' · ' + booking.company.name : '' }}
                    </span>
                  }
                  @if (isManager() && hasNotStarted(booking)) {
                    <button type="button" [disabled]="cancellingId() === booking.id" (click)="cancel(booking)">
                      Cancel
                    </button>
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
  private readonly authService = inject(AuthService);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly rooms = signal<Room[]>([]);
  private readonly bookings = signal<BookingView[]>([]);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);
  protected readonly date = signal(dateInJerusalem(this.timeService.currentTime()));
  /** The room whose booking form is open, or null when closed. */
  protected readonly bookingRoomId = signal<number | null>(null);
  protected readonly cancellingId = signal<number | null>(null);
  protected readonly lastUpdated = signal<string | null>(null);
  protected readonly refreshFailed = signal(false);
  protected readonly isManager = computed(() => this.authService.currentUser()?.role === 'manager');

  private pollTimer: ReturnType<typeof setInterval> | undefined;
  private refreshInFlight = false;
  /** A refresh requested while one was in flight (e.g. right after booking) runs when it finishes. */
  private refreshQueued = false;

  /** Re-derived whenever `now` ticks or bookings change: no server write is needed to flip a status. */
  protected readonly cards = computed(() => {
    const nowMs = this.timeService.now();
    const bookingsByRoom = new Map<number, BookingView[]>();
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

    const onVisibilityChange = () => {
      if (this.document.hidden) {
        this.stopPolling();
      } else {
        // Catch up immediately on return, then resume the regular interval.
        this.refreshBookings();
        this.startPolling();
      }
    };
    this.document.addEventListener('visibilitychange', onVisibilityChange);
    this.destroyRef.onDestroy(() => {
      this.stopPolling();
      this.document.removeEventListener('visibilitychange', onVisibilityChange);
    });
    if (!this.document.hidden) {
      this.startPolling();
    }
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
          this.applyBookings(bookings.bookings);
          this.loading.set(false);
        },
        error: () => {
          this.loadError.set("Couldn't load rooms. Please try again.");
          this.loading.set(false);
        },
      });
  }

  protected hasNotStarted(booking: BookingView): boolean {
    return Date.parse(booking.startTime) > this.timeService.now();
  }

  protected onBooked(): void {
    this.bookingRoomId.set(null);
    this.refreshBookings();
  }

  /** Manager only: the server enforces the permission; the button is just hidden from members. */
  protected cancel(booking: BookingView): void {
    const who = booking.user ? ` for ${booking.user.email}` : '';
    if (!window.confirm(`Cancel the ${this.time(booking.startTime)}–${this.time(booking.endTime)} booking${who}?`)) {
      return;
    }
    this.cancellingId.set(booking.id);
    this.actionError.set(null);
    this.bookingsService
      .cancel(booking.id)
      .pipe(
        finalize(() => this.cancellingId.set(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => this.refreshBookings(),
        error: (error: unknown) => {
          this.actionError.set(readServerMessage(error) ?? "Couldn't cancel the booking. Please try again.");
          this.refreshBookings();
        },
      });
  }

  private startPolling(): void {
    this.stopPolling();
    this.pollTimer = setInterval(() => this.refreshBookings({ fromPoll: true }), POLL_INTERVAL_MS);
  }

  private stopPolling(): void {
    clearInterval(this.pollTimer);
    this.pollTimer = undefined;
  }

  /** Silent refresh: never shows the loading state; on failure keeps the last data. */
  private refreshBookings(options: { fromPoll?: boolean } = {}): void {
    if (this.loading() || this.loadError()) {
      return;
    }
    if (this.refreshInFlight) {
      // Never overlap requests. A poll tick is simply skipped; an explicit refresh runs afterwards.
      this.refreshQueued ||= !options.fromPoll;
      return;
    }
    this.refreshInFlight = true;
    this.date.set(dateInJerusalem(this.timeService.currentTime()));
    this.bookingsService
      .listForDay(this.date())
      .pipe(
        finalize(() => {
          this.refreshInFlight = false;
          if (this.refreshQueued) {
            this.refreshQueued = false;
            this.refreshBookings();
          }
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (response) => this.applyBookings(response.bookings),
        // A 401 is handled by the auth interceptor (logout and redirect).
        error: () => this.refreshFailed.set(true),
      });
  }

  private applyBookings(bookings: BookingView[]): void {
    this.bookings.set(bookings);
    this.refreshFailed.set(false);
    this.lastUpdated.set(formatTimeWithSeconds(this.timeService.currentTime()));
  }
}
