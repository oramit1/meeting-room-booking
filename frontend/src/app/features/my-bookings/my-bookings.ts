import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { MyBooking } from '../../core/api/api.models';
import { BookingsService } from '../../core/api/bookings.service';
import { readServerMessage } from '../../core/api/http-error';
import { formatDate, formatTime } from '../../core/time/jerusalem-time';
import { TimeService } from '../../core/time/time.service';
import { Button } from '../../shared/button/button';
import { ConfirmDialogService } from '../../shared/dialog/confirm-dialog.service';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { Icon } from '../../shared/icons/icon';
import { Skeleton } from '../../shared/skeleton/skeleton';
import { ToastService } from '../../shared/toast/toast.service';

type Tab = 'upcoming' | 'past';

@Component({
  selector: 'app-my-bookings',
  imports: [Button, EmptyState, Icon, Skeleton, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './my-bookings.scss',
  template: `
    <header class="page-header">
      <h1>My bookings</h1>
      <p class="muted">Times in Asia/Jerusalem</p>
    </header>

    <div class="tabs" role="tablist" aria-label="Bookings">
      <button type="button" role="tab" id="tab-upcoming" aria-controls="panel"
        [attr.aria-selected]="tab() === 'upcoming'" [class.active]="tab() === 'upcoming'" (click)="tab.set('upcoming')">
        Upcoming <span class="count">{{ upcoming().length }}</span>
      </button>
      <button type="button" role="tab" id="tab-past" aria-controls="panel"
        [attr.aria-selected]="tab() === 'past'" [class.active]="tab() === 'past'" (click)="tab.set('past')">
        Past and cancelled <span class="count">{{ pastAndCancelled().length }}</span>
      </button>
    </div>

    @if (actionError(); as message) {
      <div class="alert alert-error" role="alert">
        <app-icon name="alert" />
        <span>{{ message }}</span>
      </div>
    }

    <section id="panel" role="tabpanel" [attr.aria-labelledby]="tab() === 'upcoming' ? 'tab-upcoming' : 'tab-past'">
      @if (loading()) {
        <ul class="list" aria-busy="true" aria-label="Loading bookings">
          @for (placeholder of [1, 2, 3]; track placeholder) {
            <li class="row">
              <div class="details">
                <app-skeleton width="third" height="text" />
                <app-skeleton width="half" height="text" />
              </div>
            </li>
          }
        </ul>
      } @else if (loadError(); as message) {
        <app-empty-state icon="alert" title="Couldn't load your bookings" [hint]="message">
          <app-button variant="primary" (click)="load()">Retry</app-button>
        </app-empty-state>
      } @else if (visibleBookings().length === 0) {
        @if (tab() === 'upcoming') {
          <app-empty-state icon="calendar" title="No upcoming bookings" hint="Find a free room on the dashboard.">
            <a class="link-button" routerLink="/dashboard">Book a room</a>
          </app-empty-state>
        } @else {
          <app-empty-state icon="clock" title="Nothing here yet" hint="Past and cancelled bookings show up here." />
        }
      } @else {
        <ul class="list">
          @for (booking of visibleBookings(); track booking.id) {
            <li class="row" [class.cancelled]="booking.status === 'cancelled'">
              <div class="details">
                <span class="room">{{ booking.roomName }}</span>
                <span class="when tabular">
                  {{ date(booking.startTime) }} · {{ time(booking.startTime) }}–{{ time(booking.endTime) }}
                </span>
              </div>
              <span class="badge" [class]="'badge badge-' + badgeKind(booking)">{{ statusLabel(booking) }}</span>
              @if (canCancel(booking)) {
                <app-button size="sm" [danger]="true" [loading]="cancellingId() === booking.id"
                  [ariaLabel]="'Cancel booking of ' + booking.roomName + ' on ' + date(booking.startTime)"
                  (click)="cancel(booking)">
                  Cancel
                </app-button>
              }
            </li>
          }
        </ul>
      }
    </section>
  `,
})
export class MyBookings {
  private readonly bookingsService = inject(BookingsService);
  private readonly timeService = inject(TimeService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toastService = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly bookings = signal<MyBooking[]>([]);
  protected readonly tab = signal<Tab>('upcoming');
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);
  protected readonly cancellingId = signal<number | null>(null);

  /** Active and not yet ended, soonest first (display order only). Re-derived as `now` ticks. */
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

  protected readonly visibleBookings = computed(() =>
    this.tab() === 'upcoming' ? this.upcoming() : this.pastAndCancelled(),
  );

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
        error: () => this.loadError.set('Check your connection and try again.'),
      });
  }

  protected statusLabel(booking: MyBooking): string {
    if (booking.status === 'active') {
      return Date.parse(booking.endTime) > this.timeService.now() ? 'Active' : 'Completed';
    }
    return booking.cancelledByManager ? 'Cancelled by space manager' : 'Cancelled';
  }

  protected badgeKind(booking: MyBooking): 'active' | 'muted' {
    return booking.status === 'active' && Date.parse(booking.endTime) > this.timeService.now() ? 'active' : 'muted';
  }

  protected canCancel(booking: MyBooking): boolean {
    return booking.status === 'active' && Date.parse(booking.startTime) > this.timeService.now();
  }

  protected async cancel(booking: MyBooking): Promise<void> {
    const range = `${this.time(booking.startTime)}–${this.time(booking.endTime)}`;
    const confirmed = await this.confirmDialog.confirm({
      title: 'Cancel booking?',
      message: `Cancel your booking of ${booking.roomName} on ${this.date(booking.startTime)}, ${range}?`,
      confirmLabel: 'Cancel booking',
      variant: 'danger',
    });
    if (!confirmed) {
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
        next: () => {
          this.toastService.success(`Booking cancelled · ${booking.roomName} ${range}`);
          this.load();
        },
        error: (error: unknown) => {
          // e.g. 400 when the booking started in the meantime: shown inline, next to the list.
          this.actionError.set(readServerMessage(error) ?? "Couldn't cancel the booking. Please try again.");
          this.load();
        },
      });
  }
}
