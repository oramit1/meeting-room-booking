import { Injectable } from '@nestjs/common';

/** The single place the server reads "now", so tests can control time if needed. */
@Injectable()
export class ClockService {
  now(): Date {
    return new Date();
  }

  /** "Now" truncated to the minute: a booking starting in the current minute is not in the past. */
  nowTruncatedToMinute(): Date {
    const now = this.now();
    now.setSeconds(0, 0);
    return now;
  }
}
