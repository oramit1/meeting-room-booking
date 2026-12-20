import { computeRoomStatus } from './room-status';

// Winter: Asia/Jerusalem is UTC+02:00, so 10:00 local is 08:00Z.
const booking = (start: string, end: string) => ({
  startTime: `2030-01-15T${start}:00+02:00`,
  endTime: `2030-01-15T${end}:00+02:00`,
});
const at = (time: string) => Date.parse(`2030-01-15T${time}+02:00`);

describe('computeRoomStatus', () => {
  it('is free for the rest of the day with no bookings', () => {
    expect(computeRoomStatus([], at('09:00:00'))).toEqual({
      occupied: false,
      subtitle: 'Free for the rest of the day',
    });
  });

  it('is free until the next booking starts', () => {
    expect(computeRoomStatus([booking('10:00', '11:00')], at('09:59:59'))).toEqual({
      occupied: false,
      subtitle: 'Free until 10:00',
    });
  });

  it('flips to occupied exactly at the start minute (inclusive start)', () => {
    expect(computeRoomStatus([booking('10:00', '11:00')], at('10:00:00'))).toEqual({
      occupied: true,
      subtitle: 'Occupied until 11:00',
    });
  });

  it('is free again exactly at the end (exclusive end)', () => {
    expect(computeRoomStatus([booking('10:00', '11:00')], at('11:00:00')).occupied).toBe(false);
  });

  it('reports the end of a back-to-back chain as the occupied-until time', () => {
    const bookings = [booking('11:00', '12:00'), booking('10:00', '11:00'), booking('13:00', '14:00')];
    expect(computeRoomStatus(bookings, at('10:30:00')).subtitle).toBe('Occupied until 12:00');
  });
});
