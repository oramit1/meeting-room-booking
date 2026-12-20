import { DestroyRef, Injectable, inject, signal } from '@angular/core';

const MINUTE_MS = 60_000;

/**
 * Owns the server time offset, so a wrong client clock doesn't affect room status.
 * `now` ticks at each minute boundary of server time, so a room flips status on the minute.
 */
@Injectable({ providedIn: 'root' })
export class TimeService {
  private offsetMs = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly nowSignal = signal(Date.now());

  /** Server-corrected epoch milliseconds, updated at every minute boundary. */
  readonly now = this.nowSignal.asReadonly();

  constructor() {
    this.scheduleNextTick();
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  /** Server-corrected current time, read on demand (not reactive). */
  currentTime(): number {
    return Date.now() + this.offsetMs;
  }

  updateFromServerTime(serverTime: string): void {
    const serverMs = Date.parse(serverTime);
    if (Number.isNaN(serverMs)) {
      return;
    }
    this.offsetMs = serverMs - Date.now();
    this.tick();
  }

  private tick(): void {
    this.nowSignal.set(this.currentTime());
    this.scheduleNextTick();
  }

  /**
   * Re-aligns to the next boundary every time instead of a fixed setInterval: no drift, and if a
   * timer fires a few ms early, the next one follows almost immediately at the boundary.
   */
  private scheduleNextTick(): void {
    clearTimeout(this.timer);
    const delay = MINUTE_MS - (this.currentTime() % MINUTE_MS);
    this.timer = setTimeout(() => this.tick(), delay);
  }
}
