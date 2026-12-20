import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TimeoutError, timeout } from 'rxjs';
import { BookingView, CreateBookingRequest, Room } from '../../core/api/api.models';
import { BookingsService } from '../../core/api/bookings.service';
import { readServerMessage } from '../../core/api/http-error';
import { defaultBookingSlot, formatDuration } from '../../core/time/booking-time';
import { dateInJerusalem, formatTime } from '../../core/time/jerusalem-time';
import { TimeService } from '../../core/time/time.service';
import { Button } from '../../shared/button/button';
import { Dialog } from '../../shared/dialog/dialog';
import { Icon } from '../../shared/icons/icon';
import { ToastService } from '../../shared/toast/toast.service';

const MAX_DURATION_MS = 4 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 15_000;

interface FieldErrors {
  start: string | null;
  end: string | null;
}

@Component({
  selector: 'app-booking-form',
  imports: [Dialog, Button, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './booking-form.scss',
  template: `
    <app-dialog [title]="'Book ' + roomName()" [locked]="submitting()" (closed)="closed.emit()">
      <form class="form" novalidate (submit)="submit($event)">
        @if (serverError(); as message) {
          <div class="alert alert-error" role="alert">
            <app-icon name="alert" />
            <span>{{ message }}</span>
          </div>
        }

        <div class="field">
          <label for="booking-room">Room</label>
          <select #roomSelect id="booking-room" class="input" (change)="setRoom(inputValue($event))">
            @for (room of rooms(); track room.id) {
              <option [value]="room.id" [selected]="room.id === roomId()">{{ room.name }}</option>
            }
          </select>
        </div>

        <div class="field">
          <label for="booking-date">Date</label>
          <input id="booking-date" class="input" type="date" required [min]="today()" [value]="date()"
            (input)="setField(date, inputValue($event))" />
        </div>

        <div class="times">
          <div class="field">
            <label for="booking-start">Start time</label>
            <input id="booking-start" class="input tabular" type="time" step="900" required [value]="startTime()"
              [attr.aria-invalid]="fieldErrors().start ? 'true' : null"
              [attr.aria-describedby]="fieldErrors().start ? 'booking-start-error' : null"
              (input)="setField(startTime, inputValue($event))" />
            @if (fieldErrors().start; as message) {
              <p id="booking-start-error" class="field-error">{{ message }}</p>
            }
          </div>
          <div class="field">
            <label for="booking-end">End time</label>
            <input id="booking-end" class="input tabular" type="time" step="900" required [value]="endTime()"
              [attr.aria-invalid]="fieldErrors().end ? 'true' : null"
              [attr.aria-describedby]="fieldErrors().end ? 'booking-end-error' : 'booking-duration'"
              (input)="setField(endTime, inputValue($event))" />
            @if (fieldErrors().end; as message) {
              <p id="booking-end-error" class="field-error">{{ message }}</p>
            } @else if (durationLabel(); as duration) {
              <p id="booking-duration" class="field-hint">Duration: {{ duration }}</p>
            }
          </div>
        </div>

        @if (overlapsKnownBooking()) {
          <div class="alert alert-warning" role="status">
            <app-icon name="info" />
            <span>Looks like this overlaps an existing booking</span>
          </div>
        }

        <div class="actions">
          <app-button [disabled]="submitting()" (click)="close()">Cancel</app-button>
          @if (canRetry()) {
            <app-button variant="primary" [loading]="submitting()" (click)="retry()">Retry</app-button>
          } @else {
            <app-button type="submit" variant="primary" [loading]="submitting()" [disabled]="!isValid()">
              Book
            </app-button>
          }
        </div>
      </form>
    </app-dialog>
  `,
})
export class BookingForm implements OnInit {
  private readonly bookingsService = inject(BookingsService);
  private readonly timeService = inject(TimeService);
  private readonly toastService = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = viewChild.required(Dialog);
  private readonly roomSelect = viewChild.required<ElementRef<HTMLSelectElement>>('roomSelect');

  readonly rooms = input.required<Room[]>();
  readonly initialRoomId = input.required<number>();
  readonly initialDate = input.required<string>();
  /** Bookings the dashboard already knows (for `knownBookingsDate`), used for a non-blocking overlap hint. */
  readonly knownBookings = input<BookingView[]>([]);
  readonly knownBookingsDate = input<string | null>(null);
  readonly booked = output<void>();
  readonly closed = output<void>();

  protected readonly roomId = signal(0);
  protected readonly date = signal('');
  protected readonly startTime = signal('');
  protected readonly endTime = signal('');
  protected readonly submitting = signal(false);
  protected readonly serverError = signal<string | null>(null);
  /** Set after a network error or timeout: Retry resends exactly this request, same key included. */
  private readonly pendingRetry = signal<CreateBookingRequest | null>(null);
  protected readonly canRetry = computed(() => this.pendingRetry() !== null);

  /** Identifies one booking attempt; replaced whenever the request changes or gets a final answer. */
  private idempotencyKey = crypto.randomUUID();

  protected readonly today = computed(() => dateInJerusalem(this.timeService.now()));
  protected readonly roomName = computed(
    () => this.rooms().find((room) => room.id === this.roomId())?.name ?? 'a room',
  );

  private readonly window = computed(() => {
    if (!this.date() || !this.startTime() || !this.endTime()) {
      return null;
    }
    const start = this.toInstant(this.startTime());
    const end = this.toInstant(this.endTime());
    return Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) ? null : { start, end };
  });

  /** Mirrors the server rules for fast feedback only; the server stays the authority. */
  protected readonly fieldErrors = computed<FieldErrors>(() => {
    const window = this.window();
    if (!window) {
      return { start: null, end: null };
    }
    const minuteStart = Math.floor(this.timeService.now() / 60_000) * 60_000;
    const start = window.start.getTime() < minuteStart ? 'Start time is in the past' : null;
    let end: string | null = null;
    if (window.end <= window.start) {
      end = 'End time must be after start time';
    } else if (window.end.getTime() - window.start.getTime() > MAX_DURATION_MS) {
      end = 'Maximum is 4 hours';
    }
    return { start, end };
  });

  protected readonly durationLabel = computed(() => {
    const window = this.window();
    return window && window.end > window.start ? formatDuration(window.end.getTime() - window.start.getTime()) : null;
  });

  protected readonly isValid = computed(() => {
    const errors = this.fieldErrors();
    return this.window() !== null && errors.start === null && errors.end === null;
  });

  protected readonly overlapsKnownBooking = computed(() => {
    const window = this.window();
    if (!window || this.date() !== this.knownBookingsDate()) {
      return false;
    }
    return this.knownBookings().some(
      (booking) =>
        booking.roomId === this.roomId() &&
        Date.parse(booking.startTime) < window.end.getTime() &&
        Date.parse(booking.endTime) > window.start.getTime(),
    );
  });

  constructor() {
    // After the dialog opens (which focuses its first control), move focus to the first field.
    afterNextRender(() => queueMicrotask(() => this.roomSelect().nativeElement.focus()));
  }

  ngOnInit(): void {
    const slot = defaultBookingSlot(this.timeService.currentTime());
    this.roomId.set(this.initialRoomId());
    this.date.set(this.initialDate() > slot.date ? this.initialDate() : slot.date);
    this.startTime.set(slot.startTime);
    this.endTime.set(slot.endTime);
  }

  protected inputValue(event: Event): string {
    return (event.target as HTMLInputElement | HTMLSelectElement).value;
  }

  protected setRoom(value: string): void {
    this.roomId.set(Number(value));
    this.onRequestChanged();
  }

  protected setField(field: typeof this.date, value: string): void {
    field.set(value);
    this.onRequestChanged();
  }

  protected close(): void {
    this.dialog().requestClose();
  }

  protected submit(event: Event): void {
    event.preventDefault();
    const window = this.window();
    if (this.submitting() || !window || !this.isValid()) {
      return;
    }
    this.send({
      roomId: this.roomId(),
      startTime: window.start.toISOString(),
      endTime: window.end.toISOString(),
      idempotencyKey: this.idempotencyKey,
    });
  }

  protected retry(): void {
    const request = this.pendingRetry();
    if (request) {
      this.send(request);
    }
  }

  private send(request: CreateBookingRequest): void {
    this.submitting.set(true);
    this.serverError.set(null);
    this.bookingsService
      .create(request)
      .pipe(timeout(REQUEST_TIMEOUT_MS), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.submitting.set(false);
          this.finishAttempt();
          this.toastService.success(
            `${this.roomName()} booked · ${formatTime(request.startTime)}–${formatTime(request.endTime)}`,
          );
          this.booked.emit();
        },
        error: (error: unknown) => {
          this.submitting.set(false);
          if (isNetworkFailure(error)) {
            // The server may or may not have created it: keep the same key so a retry is safe.
            this.pendingRetry.set(request);
            this.serverError.set("Couldn't reach the server");
            return;
          }
          this.finishAttempt();
          this.serverError.set(bookingErrorMessage(error));
        },
      });
  }

  /** Any change to room, date or times is a new booking request, so it gets a new key. */
  private onRequestChanged(): void {
    this.finishAttempt();
    this.serverError.set(null);
  }

  private finishAttempt(): void {
    this.idempotencyKey = crypto.randomUUID();
    this.pendingRetry.set(null);
  }

  /**
   * Known limitation: assumes the browser is in Israel, so local date and time inputs are
   * interpreted as Asia/Jerusalem. toISOString() then sends an unambiguous UTC instant.
   */
  private toInstant(time: string): Date {
    return new Date(`${this.date()}T${time}`);
  }
}

function isNetworkFailure(error: unknown): boolean {
  return error instanceof TimeoutError || (error instanceof HttpErrorResponse && error.status === 0);
}

function bookingErrorMessage(error: unknown): string {
  if (!(error instanceof HttpErrorResponse)) {
    return 'Something went wrong. Please try again.';
  }
  if (error.status === 409) {
    return 'This room is already booked for part of that time';
  }
  return readServerMessage(error) ?? 'Something went wrong. Please try again.';
}
