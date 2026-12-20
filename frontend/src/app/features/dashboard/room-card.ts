import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { BookingView, Room } from '../../core/api/api.models';
import { formatTime } from '../../core/time/jerusalem-time';
import { Button } from '../../shared/button/button';
import { StatusPill } from '../../shared/status-pill/status-pill';
import { DayTimeline } from './day-timeline';
import { RoomStatus } from './room-status';

@Component({
  selector: 'app-room-card',
  imports: [Button, StatusPill, DayTimeline],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './room-card.scss',
  host: { '[class.occupied]': 'status().occupied' },
  template: `
    <header class="header">
      <h2>{{ room().name }}</h2>
      <app-status-pill [occupied]="status().occupied" />
    </header>
    <p class="subtitle">{{ status().subtitle }}</p>

    <app-day-timeline [bookings]="bookings()" [day]="day()" [nowMs]="nowMs()" />

    <ul class="bookings">
      @for (booking of remainingBookings(); track booking.id) {
        <li>
          <span class="time tabular">{{ time(booking.startTime) }}–{{ time(booking.endTime) }}</span>
          @if (booking.isMine) {
            <span class="you">You</span>
          }
          @if (booking.user) {
            <span class="booker">{{ booking.user.email }}{{ booking.company ? ' · ' + booking.company.name : '' }}</span>
          }
          @if (isManager() && hasNotStarted(booking)) {
            <app-button class="cancel" variant="ghost" size="sm" [danger]="true"
              [loading]="cancellingId() === booking.id"
              [ariaLabel]="'Cancel booking ' + time(booking.startTime) + '–' + time(booking.endTime)"
              (click)="cancelBooking.emit(booking)">
              Cancel
            </app-button>
          }
        </li>
      } @empty {
        <li class="none">No more bookings today</li>
      }
    </ul>

    <app-button class="book" variant="primary" [fullWidth]="true" (click)="book.emit(room().id)">
      Book {{ room().name }}
    </app-button>
  `,
})
export class RoomCard {
  readonly room = input.required<Room>();
  readonly bookings = input.required<BookingView[]>();
  readonly status = input.required<RoomStatus>();
  readonly day = input.required<string>();
  readonly nowMs = input.required<number>();
  readonly isManager = input(false);
  readonly cancellingId = input<number | null>(null);
  readonly book = output<number>();
  readonly cancelBooking = output<BookingView>();

  /** Bookings that haven't ended yet; past ones stay visible on the timeline. */
  protected readonly remainingBookings = computed(() =>
    this.bookings().filter((booking) => Date.parse(booking.endTime) > this.nowMs()),
  );

  protected readonly time = formatTime;

  protected hasNotStarted(booking: BookingView): boolean {
    return Date.parse(booking.startTime) > this.nowMs();
  }
}
