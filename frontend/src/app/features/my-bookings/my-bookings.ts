import { NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { MyBooking } from '../../core/api/api.models';
import { BookingsService } from '../../core/api/bookings.service';
import { readServerMessage } from '../../core/api/http-error';
import { formatDate, formatTime } from '../../core/time/jerusalem-time';
import { TimeService } from '../../core/time/time.service';

@Component({
  selector: 'app-my-bookings',
  styleUrl: './my-bookings.scss',
  template: `
    <h1>My bookings</h1>
    <p class="muted">Times in Asia/Jerusalem</p>

    @if (actionError(); as message) {
      <p class="error" role="alert">{{ message }}</p>
    }

    @if (loading()) {
      <p>Loading…</p>
    } @else if (loadError(); as message) {
      <p class="error" role="alert">{{ message }}</p>
      <button type="button" (click)="load()">Retry</button>
    } @else {
      <h2>Upcoming</h2>
      <ul class="booking-list">
        @for (booking of upcoming(); track booking.id) {
          <li>
            <ng-container *ngTemplateOutlet="row; context: { $implicit: booking }" />
          </li>
        } @empty {
          <li class="muted">No upcoming bookings</li>
        }
      </ul>

      <h2>Past and cancelled</h2>
      <ul class="booking-list">
        @for (booking of pastAndCancelled(); track booking.id) {
          <li>
            <ng-container *ngTemplateOutlet="row; context: { $implicit: booking }" />
          </li>
        } @empty {
          <li class="muted">Nothing here yet</li>
        }
      </ul>
    }

    <ng-template #row let-booking>
      <strong>{{ booking.roomName }}</strong>
      · {{ date(booking.startTime) }}, {{ time(booking.startTime) }}–{{ time(booking.endTime) }}
      <span class="badge" [class.cancelled]="booking.status === 'cancelled'">{{ statusLabel(booking) }}</span>
      @if (canCancel(booking)) {
        <button type="button" [disabled]="cancellingId() === booking.id" (click)="cancel(booking)">Cancel</button>
      }
    </ng-template>
  `,
  imports: [NgTemplateOutlet],
})
export class MyBookings {
  private readonly bookingsService = inject(BookingsService);
  private readonly timeService = inject(TimeService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly bookings = signal<MyBooking[]>([]);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);
  protected readonly cancellingId = signal<number | null>(null);

  /** Active and not yet ended, soonest first. Re-derived as `now` ticks. */
  protected readonly upcoming = computed(() => {
    const nowMs = this.timeService.now();
    return this.bookings()
      .filter((booking) => booking.status === 'active' && Date.parse(booking.endTime) > nowMs)
      .sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime));
  });

  /** Everything else, newest first (the API order). */
  protected readonly pastAndCancelled = computed(() => {
    const upcomingIds = new Set(this.upcoming().map((booking) => booking.id));
    return this.bookings().filter((booking) => !upcomingIds.has(booking.id));
  });

  protected readonly time = formatTime;
  protected readonly date = formatDate;

  constructor() {
    this.load();
  }

  protected load(): void {
    this.loadError.set(null);
    this.bookingsService
      .listMine()
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (response) => this.bookings.set(response.bookings),
        error: () => this.loadError.set("Couldn't load your bookings. Please try again."),
      });
  }

  protected statusLabel(booking: MyBooking): string {
    if (booking.status === 'active') {
      return 'Active';
    }
    return booking.cancelledByManager ? 'Cancelled by space manager' : 'Cancelled';
  }

  protected canCancel(booking: MyBooking): boolean {
    return booking.status === 'active' && Date.parse(booking.startTime) > this.timeService.now();
  }

  protected cancel(booking: MyBooking): void {
    const description = `${booking.roomName}, ${this.date(booking.startTime)} ${this.time(booking.startTime)}`;
    if (!window.confirm(`Cancel your booking for ${description}?`)) {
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
        next: () => this.load(),
        error: (error: unknown) => {
          // e.g. 400 when the booking started in the meantime.
          this.actionError.set(readServerMessage(error) ?? "Couldn't cancel the booking. Please try again.");
          this.load();
        },
      });
  }
}
