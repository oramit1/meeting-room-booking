import { defaultBookingSlot, formatDuration } from './booking-time';

// Winter: Asia/Jerusalem is UTC+02:00.
const jerusalem = (dateTime: string) => Date.parse(`${dateTime}+02:00`);

describe('formatDuration', () => {
  it.each([
    [30 * 60_000, '30m'],
    [60 * 60_000, '1h'],
    [90 * 60_000, '1h 30m'],
    [4 * 60 * 60_000, '4h'],
    [4 * 60 * 60_000 + 15 * 60_000, '4h 15m'],
    [0, '0m'],
  ])('formats %i ms as %s', (durationMs, expected) => {
    expect(formatDuration(durationMs)).toBe(expected);
  });
});

describe('defaultBookingSlot', () => {
  it('starts at the next quarter hour and lasts one hour', () => {
    expect(defaultBookingSlot(jerusalem('2030-01-15T10:07:30'))).toEqual({
      date: '2030-01-15',
      startTime: '10:15',
      endTime: '11:15',
    });
  });

  it('moves to the following quarter when exactly on a boundary', () => {
    expect(defaultBookingSlot(jerusalem('2030-01-15T10:15:00')).startTime).toBe('10:30');
  });

  it('rolls the hour over', () => {
    expect(defaultBookingSlot(jerusalem('2030-01-15T10:50:00'))).toMatchObject({
      startTime: '11:00',
      endTime: '12:00',
    });
  });

  it('uses Asia/Jerusalem, not UTC (08:07Z is 10:07 in Jerusalem)', () => {
    expect(defaultBookingSlot(Date.parse('2030-01-15T08:07:00Z')).startTime).toBe('10:15');
  });

  it('moves to tomorrow morning when the slot would cross midnight', () => {
    expect(defaultBookingSlot(jerusalem('2030-01-15T23:10:00'))).toEqual({
      date: '2030-01-16',
      startTime: '00:00',
      endTime: '01:00',
    });
  });
});
