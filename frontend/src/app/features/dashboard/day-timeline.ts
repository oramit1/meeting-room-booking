import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { BookingView } from '../../core/api/api.models';
import { formatTime } from '../../core/time/jerusalem-time';
import { computeTimeline, formatMinutes } from './timeline';

/**
 * A room's day as a strip (07:00–21:00, widened when needed). Own bookings use the accent color,
 * others neutral. Segments are focusable and labelled; the manager also sees who booked.
 * Positions are dynamic, so they are the only style bindings in the app.
 */
@Component({
  selector: 'app-day-timeline',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './day-timeline.scss',
  template: `
    <div class="track" role="group" [attr.aria-label]="'Bookings today, ' + rangeLabel()">
      @for (segment of timeline().segments; track segment.booking.id) {
        <span
          class="segment"
          [class.mine]="segment.booking.isMine"
          [class.end-half]="segment.leftPercent > 50"
          tabindex="0"
          role="img"
          [attr.aria-label]="label(segment.booking)"
          [style.left.%]="segment.leftPercent"
          [style.width.%]="segment.widthPercent"
        >
          <span class="tooltip" aria-hidden="true">{{ label(segment.booking) }}</span>
        </span>
      }
      @if (timeline().nowPercent; as nowPercent) {
        <span class="now" aria-hidden="true" [style.left.%]="nowPercent"></span>
      }
    </div>
    <div class="scale tabular" aria-hidden="true">
      <span>{{ startLabel() }}</span>
      <span>{{ endLabel() }}</span>
    </div>
  `,
})
export class DayTimeline {
  readonly bookings = input.required<BookingView[]>();
  readonly day = input.required<string>();
  readonly nowMs = input.required<number>();

  protected readonly timeline = computed(() =>
    computeTimeline(
      this.bookings().map((booking) => ({ booking, startTime: booking.startTime, endTime: booking.endTime })),
      this.day(),
      this.nowMs(),
    ),
  );
  protected readonly startLabel = computed(() => formatMinutes(this.timeline().startMinutes));
  protected readonly endLabel = computed(() => formatMinutes(this.timeline().endMinutes));
  protected readonly rangeLabel = computed(() => `${this.startLabel()} to ${this.endLabel()}`);

  protected label(booking: BookingView): string {
    const range = `${formatTime(booking.startTime)}–${formatTime(booking.endTime)}`;
    if (booking.isMine) {
      return `${range}, your booking`;
    }
    if (booking.user) {
      return `${range}, ${booking.user.email}${booking.company ? `, ${booking.company.name}` : ''}`;
    }
    return `${range}, booked`;
  }
}
