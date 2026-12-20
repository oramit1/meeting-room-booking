import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TimeoutError, timeout } from 'rxjs';
import { CreateBookingRequest, Room } from '../../core/api/api.models';
import { BookingsService } from '../../core/api/bookings.service';
import { TimeService } from '../../core/time/time.service';

const MAX_DURATION_MS = 4 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 15_000;

@Component({
  selector: 'app-booking-form',
  template: `
    <form class="booking-form" (submit)="submit($event)">
      <h2>Book a room</h2>

      <label for="booking-room">Room</label>
      <select id="booking-room" (change)="setRoom(inputValue($event))">
        @for (room of rooms(); track room.id) {
          <option [value]="room.id" [selected]="room.id === roomId()">{{ room.name }}</option>
        }
      </select>

      <label for="booking-date">Date</label>
      <input id="booking-date" type="date" required [value]="date()" (input)="setField(date, inputValue($event))" />

      <label for="booking-start">Start time</label>
      <input id="booking-start" type="time" required [value]="startTime()" (input)="setField(startTime, inputValue($event))" />

      <label for="booking-end">End time</label>
      <input id="booking-end" type="time" required [value]="endTime()" (input)="setField(endTime, inputValue($event))" />

      @if (clientError(); as message) {
        <p class="error">{{ message }}</p>
      }
      @if (serverError(); as message) {
        <p class="error" role="alert">{{ message }}</p>
      }

      <div class="actions">
        @if (canRetry()) {
          <button type="button" [disabled]="submitting()" (click)="retry()">Retry</button>
        } @else {
          <button type="submit" [disabled]="submitting() || !isComplete() || clientError() !== null">
            {{ submitting() ? 'Booking…' : 'Book' }}
          </button>
        }
        <button type="button" (click)="closed.emit()">Cancel</button>
      </div>
    </form>
  `,
})
export class BookingForm implements OnInit {
  private readonly bookingsService = inject(BookingsService);
  private readonly timeService = inject(TimeService);
  private readonly destroyRef = inject(DestroyRef);

  readonly rooms = input.required<Room[]>();
  readonly initialRoomId = input.required<number>();
  readonly initialDate = input.required<string>();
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

  protected readonly isComplete = computed(() => !!this.date() && !!this.startTime() && !!this.endTime());

  /** Mirrors the server rules for fast feedback only; the server stays the authority. */
  protected readonly clientError = computed<string | null>(() => {
    if (!this.isComplete()) {
      return null;
    }
    const start = this.toInstant(this.startTime());
    const end = this.toInstant(this.endTime());
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      return 'Please enter a valid date and time';
    }
    if (end <= start) {
      return 'End time must be after start time';
    }
    if (end.getTime() - start.getTime() > MAX_DURATION_MS) {
      return 'A booking can be at most 4 hours';
    }
    const minuteStart = Math.floor(this.timeService.now() / 60_000) * 60_000;
    if (start.getTime() < minuteStart) {
      return 'Start time is in the past';
    }
    return null;
  });

  ngOnInit(): void {
    this.roomId.set(this.initialRoomId());
    this.date.set(this.initialDate());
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

  protected submit(event: Event): void {
    event.preventDefault();
    if (this.submitting() || !this.isComplete() || this.clientError() !== null) {
      return;
    }
    this.send({
      roomId: this.roomId(),
      startTime: this.toInstant(this.startTime()).toISOString(),
      endTime: this.toInstant(this.endTime()).toISOString(),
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
  const message: unknown = (error.error as { message?: unknown } | null)?.message;
  if (Array.isArray(message)) {
    return message.join('. ');
  }
  if (typeof message === 'string') {
    return message;
  }
  return 'Something went wrong. Please try again.';
}
