import { ChangeDetectionStrategy, Component, DOCUMENT, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, forkJoin } from 'rxjs';
import { BookingView, Room } from '../../core/api/api.models';
import { BookingsService } from '../../core/api/bookings.service';
import { readServerMessage } from '../../core/api/http-error';
import { RoomsService } from '../../core/api/rooms.service';
import { AuthService } from '../../core/auth/auth.service';
import { dateInJerusalem, formatLongDate, formatTime, formatTimeWithSeconds } from '../../core/time/jerusalem-time';
import { TimeService } from '../../core/time/time.service';
import { Button } from '../../shared/button/button';
import { ConfirmDialogService } from '../../shared/dialog/confirm-dialog.service';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { Skeleton } from '../../shared/skeleton/skeleton';
import { ToastService } from '../../shared/toast/toast.service';
import { BookingForm } from './booking-form';
import { RoomCard } from './room-card';
import { computeRoomStatus } from './room-status';

/** Live updates use polling instead of SSE (see README, "Real-time updates: polling instead of SSE"). */
export const POLL_INTERVAL_MS = 10_000;
const SKELETON_CARDS = [1, 2, 3, 4];

@Component({
  selector: 'app-dashboard',
  imports: [BookingForm, RoomCard, Button, EmptyState, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './dashboard.scss',
  template: `
    <header class="page-header">
      <div>
        <h1>Today, {{ longDate() }}</h1>
        @if (!loading() && !loadError()) {
          <p class="summary">{{ freeSummary() }}</p>
        }
      </div>
      @if (lastUpdated(); as updated) {
        <p class="updated tabular" [class.stale]="refreshFailed()">
          @if (refreshFailed()) {
            <span class="dot" aria-hidden="true"></span>
            Couldn't refresh ·
          }
          Updated {{ updated }}
        </p>
      }
    </header>

    @if (loading()) {
      <div class="grid" aria-busy="true" aria-label="Loading rooms">
        @for (placeholder of skeletonCards; track placeholder) {
          <div class="skeleton-card">
            <div class="skeleton-row">
              <app-skeleton width="third" height="text" />
              <app-skeleton width="third" height="pill" />
            </div>
            <app-skeleton width="half" height="text" />
            <app-skeleton height="bar" />
            <app-skeleton width="half" height="text" />
            <app-skeleton height="button" />
          </div>
        }
      </div>
    } @else if (loadError(); as message) {
      <app-empty-state icon="alert" title="Couldn't load rooms" [hint]="message">
        <app-button variant="primary" (click)="load()">Retry</app-button>
      </app-empty-state>
    } @else {
      @if (bookingRoomId(); as roomId) {
        <app-booking-form
          [rooms]="rooms()"
          [initialRoomId]="roomId"
          [initialDate]="date()"
          [knownBookings]="bookings()"
          [knownBookingsDate]="date()"
          (booked)="onBooked()"
          (closed)="bookingRoomId.set(null)"
        />
      }

      <div class="grid">
        @for (card of cards(); track card.room.id) {
          <app-room-card
            [room]="card.room"
            [bookings]="card.bookings"
            [status]="card.status"
            [day]="date()"
            [nowMs]="now()"
            [isManager]="isManager()"
            [cancellingId]="cancellingId()"
            (book)="bookingRoomId.set($event)"
            (cancelBooking)="cancel($event)"
          />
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
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toastService = inject(ToastService);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly rooms = signal<Room[]>([]);
  protected readonly bookings = signal<BookingView[]>([]);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly date = signal(dateInJerusalem(this.timeService.currentTime()));
  /** The room whose booking form is open, or null when closed. */
  protected readonly bookingRoomId = signal<number | null>(null);
  protected readonly cancellingId = signal<number | null>(null);
  protected readonly lastUpdated = signal<string | null>(null);
  protected readonly refreshFailed = signal(false);
  protected readonly isManager = computed(() => this.authService.currentUser()?.role === 'manager');
  protected readonly now = this.timeService.now;
  protected readonly longDate = computed(() => formatLongDate(this.now()));
  protected readonly skeletonCards = SKELETON_CARDS;

  private pollTimer: ReturnType<typeof setInterval> | undefined;
  private refreshInFlight = false;
  /** A refresh requested while one was in flight (e.g. right after booking) runs when it finishes. */
  private refreshQueued = false;

  /** Re-derived whenever `now` ticks or bookings change: no server write is needed to flip a status. */
  protected readonly cards = computed(() => {
    const nowMs = this.now();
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

  protected readonly freeSummary = computed(() => {
    const cards = this.cards();
    const free = cards.filter((card) => !card.status.occupied).length;
    return `${free} of ${cards.length} rooms free now`;
  });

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
          this.loadError.set('Check your connection and try again.');
          this.loading.set(false);
        },
      });
  }

  protected onBooked(): void {
    this.bookingRoomId.set(null);
    this.refreshBookings();
  }

  /** Manager only: the server enforces the permission; the button is just hidden from members. */
  protected async cancel(booking: BookingView): Promise<void> {
    const range = `${formatTime(booking.startTime)}–${formatTime(booking.endTime)}`;
    const roomName = this.rooms().find((room) => room.id === booking.roomId)?.name ?? 'this room';
    const who = booking.user ? ` for ${booking.user.email}` : '';
    const confirmed = await this.confirmDialog.confirm({
      title: 'Cancel this booking?',
      message: `${roomName}, ${range}${who}. The booker will see it was cancelled by the space manager.`,
      confirmLabel: 'Cancel booking',
      variant: 'danger',
    });
    if (!confirmed) {
      return;
    }
    this.cancellingId.set(booking.id);
    this.bookingsService
      .cancel(booking.id)
      .pipe(
        finalize(() => this.cancellingId.set(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.toastService.success(`Booking cancelled · ${roomName} ${range}`);
          this.refreshBookings();
        },
        error: (error: unknown) => {
          this.toastService.error(readServerMessage(error) ?? "Couldn't cancel the booking. Please try again.");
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
