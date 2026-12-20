import { computeTimeline, formatMinutes } from './timeline';

const DAY = '2030-01-15';
// Winter: Asia/Jerusalem is UTC+02:00.
const at = (time: string, day = DAY) => `${day}T${time}:00+02:00`;
const item = (id: number, start: string, end: string, startDay = DAY, endDay = DAY) => ({
  booking: { id },
  startTime: at(start, startDay),
  endTime: at(end, endDay),
});

describe('computeTimeline', () => {
  it('spans 07:00–21:00 by default and positions segments proportionally', () => {
    // 14 hours visible: 07:00 is 0%, 14:00 is 50%.
    const timeline = computeTimeline([item(1, '14:00', '17:30')], DAY, Date.parse(at('09:00')));

    expect(timeline.startMinutes).toBe(7 * 60);
    expect(timeline.endMinutes).toBe(21 * 60);
    expect(timeline.segments[0].leftPercent).toBeCloseTo(50);
    expect(timeline.segments[0].widthPercent).toBeCloseTo(25);
  });

  it('widens to whole hours when a booking falls outside the default range', () => {
    const timeline = computeTimeline([item(1, '06:30', '07:30'), item(2, '21:00', '22:15')], DAY, 0);

    expect(timeline.startMinutes).toBe(6 * 60);
    expect(timeline.endMinutes).toBe(23 * 60);
    expect(timeline.segments[0].leftPercent).toBeCloseTo((30 / (17 * 60)) * 100);
  });

  it('clips a booking that crosses midnight to the day', () => {
    const starting = computeTimeline([item(1, '23:00', '01:00', DAY, '2030-01-16')], DAY, 0);
    expect(starting.endMinutes).toBe(24 * 60);
    expect(formatMinutes(starting.endMinutes)).toBe('00:00');
    expect(starting.segments[0].leftPercent + starting.segments[0].widthPercent).toBeCloseTo(100);

    const ending = computeTimeline([item(1, '23:00', '01:00', '2030-01-14', DAY)], DAY, 0);
    expect(ending.startMinutes).toBe(0);
    expect(ending.segments[0].leftPercent).toBe(0);
  });

  it('places the now marker only when now is on this day and in range', () => {
    expect(computeTimeline([], DAY, Date.parse(at('14:00'))).nowPercent).toBeCloseTo(50);
    expect(computeTimeline([], DAY, Date.parse(at('05:00'))).nowPercent).toBeNull();
    expect(computeTimeline([], DAY, Date.parse(at('14:00', '2030-01-16'))).nowPercent).toBeNull();
  });

  it('uses Asia/Jerusalem wall clock, not UTC', () => {
    // 12:00Z is 14:00 in Jerusalem in winter: the middle of 07:00–21:00.
    expect(computeTimeline([], DAY, Date.parse('2030-01-15T12:00:00Z')).nowPercent).toBeCloseTo(50);
  });
});
