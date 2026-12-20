import { TestBed } from '@angular/core/testing';
import { TimeService } from './time.service';

describe('TimeService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2030-01-15T08:00:30.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('corrects a wrong client clock with the server time offset', () => {
    const service = TestBed.inject(TimeService);
    // The client clock is 5 minutes behind the server.
    service.updateFromServerTime('2030-01-15T08:05:30.000Z');

    expect(service.now()).toBe(Date.parse('2030-01-15T08:05:30.000Z'));
    expect(service.currentTime()).toBe(Date.parse('2030-01-15T08:05:30.000Z'));
  });

  it('ticks at the next minute boundary of server time, then every minute', () => {
    const service = TestBed.inject(TimeService);
    service.updateFromServerTime('2030-01-15T08:05:30.000Z');

    vi.advanceTimersByTime(29_999);
    expect(service.now()).toBe(Date.parse('2030-01-15T08:05:30.000Z'));

    vi.advanceTimersByTime(1);
    expect(service.now()).toBe(Date.parse('2030-01-15T08:06:00.000Z'));

    vi.advanceTimersByTime(60_000);
    expect(service.now()).toBe(Date.parse('2030-01-15T08:07:00.000Z'));
  });

  it('ignores an unparseable serverTime', () => {
    const service = TestBed.inject(TimeService);
    service.updateFromServerTime('not a date');
    expect(service.currentTime()).toBe(Date.now());
  });
});
