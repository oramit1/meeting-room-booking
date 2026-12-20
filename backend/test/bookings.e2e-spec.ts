import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { BookingEventsPublisher } from '../src/events/booking-events.publisher.js';
import { clearBookings, createTestApp, loginAs, type TestContext } from './support/test-app.js';

// A fixed future winter day, when Asia/Jerusalem is UTC+02:00.
const DAY = '2030-01-15';
const NEXT_DAY = '2030-01-16';
const at = (day: string, time: string) => `${day}T${time}:00+02:00`;

interface BookingBody {
  roomId: number;
  startTime: string;
  endTime: string;
  idempotencyKey: string;
}

describe('Bookings (e2e)', () => {
  let context: TestContext;
  let danaToken: string;
  let noaToken: string;
  let roomA: number;
  let roomB: number;
  let danaId: number;

  const server = () => context.app.getHttpServer();
  const book = (token: string, body: BookingBody) =>
    request(server()).post('/bookings').set('Authorization', `Bearer ${token}`).send(body);
  const bookingBody = (roomId: number, start: string, end: string, day = DAY): BookingBody => ({
    roomId,
    startTime: at(day, start),
    endTime: at(day, end),
    idempotencyKey: randomUUID(),
  });
  const countBookings = async () =>
    Number((await context.dataSource.query('SELECT count(*) AS count FROM bookings'))[0].count);

  beforeAll(async () => {
    context = await createTestApp();
    danaToken = await loginAs(context.app, 'dana@acme.test');
    noaToken = await loginAs(context.app, 'noa@globex.test');
    const rooms = await request(server()).get('/rooms').set('Authorization', `Bearer ${danaToken}`);
    const byName = new Map<string, number>(
      rooms.body.rooms.map((room: { id: number; name: string }) => [room.name, room.id]),
    );
    roomA = byName.get('Room A') ?? Number.NaN;
    roomB = byName.get('Room B') ?? Number.NaN;
    const users = (await context.dataSource.query(`SELECT id FROM users WHERE email = 'dana@acme.test'`)) as {
      id: number;
    }[];
    danaId = users[0].id;
  });

  beforeEach(async () => {
    await clearBookings(context.dataSource);
  });

  afterAll(async () => {
    await context.app.close();
  });

  describe('POST /bookings', () => {
    it('creates a booking → 201', async () => {
      const body = bookingBody(roomA, '10:00', '11:00');
      const response = await book(danaToken, body).expect(201);

      expect(Number.isNaN(Date.parse(response.body.serverTime))).toBe(false);
      expect(response.body.booking).toMatchObject({ roomId: roomA, isMine: true });
      expect(new Date(response.body.booking.startTime).getTime()).toBe(new Date(body.startTime).getTime());
      expect(await countBookings()).toBe(1);
    });

    it('rejects a partial overlap in the same room → 409 without revealing the booker', async () => {
      await book(danaToken, bookingBody(roomA, '10:00', '11:00')).expect(201);
      const response = await book(noaToken, bookingBody(roomA, '10:30', '11:30')).expect(409);

      expect(response.body.message).toBe('Room is already booked for part of this time');
      expect(JSON.stringify(response.body)).not.toContain('dana');
    });

    it('allows the same time in a different room → 201', async () => {
      await book(danaToken, bookingBody(roomA, '10:00', '11:00')).expect(201);
      await book(noaToken, bookingBody(roomB, '10:00', '11:00')).expect(201);
    });

    it('allows back-to-back bookings → 201', async () => {
      await book(danaToken, bookingBody(roomA, '10:00', '11:00')).expect(201);
      await book(noaToken, bookingBody(roomA, '11:00', '12:00')).expect(201);
    });

    it('a sequential retry with the same key and payload → 200 with the same booking, one row', async () => {
      const body = bookingBody(roomA, '10:00', '11:00');
      const first = await book(danaToken, body).expect(201);
      const retry = await book(danaToken, body).expect(200);

      expect(retry.body.booking.id).toBe(first.body.booking.id);
      expect(await countBookings()).toBe(1);
    });

    it('a retry with the same instant in another offset is the same payload → 200', async () => {
      const body = bookingBody(roomA, '10:00', '11:00');
      await book(danaToken, body).expect(201);
      await book(danaToken, {
        ...body,
        startTime: new Date(body.startTime).toISOString(),
        endTime: new Date(body.endTime).toISOString(),
      }).expect(200);
    });

    it('concurrent duplicates (same key and payload) → one 201 and one 200, one row', async () => {
      const body = bookingBody(roomA, '10:00', '11:00');
      const responses = await Promise.all([book(danaToken, body), book(danaToken, body)]);

      expect(responses.map((response) => response.status).sort((a, b) => a - b)).toEqual([200, 201]);
      expect(responses[0].body.booking.id).toBe(responses[1].body.booking.id);
      expect(await countBookings()).toBe(1);
    });

    it('concurrent overlapping requests with different keys → one 201 and one 409', async () => {
      const responses = await Promise.all([
        book(danaToken, bookingBody(roomA, '10:00', '11:00')),
        book(noaToken, bookingBody(roomA, '10:30', '11:30')),
      ]);

      expect(responses.map((response) => response.status).sort((a, b) => a - b)).toEqual([201, 409]);
      expect(await countBookings()).toBe(1);
    });

    it('the same key with a different payload → 422', async () => {
      const body = bookingBody(roomA, '10:00', '11:00');
      await book(danaToken, body).expect(201);
      await book(danaToken, { ...body, endTime: at(DAY, '11:30') }).expect(422);
      await book(danaToken, { ...body, roomId: roomB }).expect(422);
      expect(await countBookings()).toBe(1);
    });

    it('end before start → 400', async () => {
      await book(danaToken, bookingBody(roomA, '11:00', '10:00')).expect(400);
      await book(danaToken, bookingBody(roomA, '10:00', '10:00')).expect(400);
    });

    it('longer than 4 hours → 400, exactly 4 hours → 201', async () => {
      await book(danaToken, bookingBody(roomA, '10:00', '14:01')).expect(400);
      await book(danaToken, bookingBody(roomA, '10:00', '14:00')).expect(201);
    });

    it('a start in the past → 400', async () => {
      const response = await book(danaToken, {
        roomId: roomA,
        startTime: '2020-01-01T10:00:00Z',
        endTime: '2020-01-01T11:00:00Z',
        idempotencyKey: randomUUID(),
      }).expect(400);
      expect(response.body.message).toBe('A booking cannot start in the past');
    });

    it('a time without an offset → 400', async () => {
      await book(danaToken, {
        roomId: roomA,
        startTime: `${DAY}T10:00:00`,
        endTime: `${DAY}T11:00:00`,
        idempotencyKey: randomUUID(),
      }).expect(400);
    });

    it('malformed input → 400', async () => {
      await book(danaToken, { ...bookingBody(roomA, '10:00', '11:00'), idempotencyKey: 'not-a-uuid' }).expect(400);
      await book(danaToken, { ...bookingBody(roomA, '10:00', '11:00'), startTime: 'tomorrow' }).expect(400);
    });

    it('an unknown room → 404', async () => {
      await book(danaToken, bookingBody(999_999, '10:00', '11:00')).expect(404);
    });

    it('requires a token → 401', async () => {
      await request(server()).post('/bookings').send(bookingBody(roomA, '10:00', '11:00')).expect(401);
    });
  });

  describe('GET /bookings', () => {
    const listBookings = (token: string, date: string) =>
      request(server()).get(`/bookings?date=${date}`).set('Authorization', `Bearer ${token}`);

    it('never exposes other users and sets isMine correctly', async () => {
      await book(danaToken, bookingBody(roomA, '10:00', '11:00')).expect(201);
      await book(noaToken, bookingBody(roomB, '10:00', '11:00')).expect(201);

      const response = await listBookings(noaToken, DAY).expect(200);

      expect(Number.isNaN(Date.parse(response.body.serverTime))).toBe(false);
      expect(response.body.bookings).toHaveLength(2);
      for (const booking of response.body.bookings) {
        expect(Object.keys(booking).sort()).toEqual(['endTime', 'id', 'isMine', 'roomId', 'startTime']);
      }
      const mine = response.body.bookings.find((booking: { roomId: number }) => booking.roomId === roomB);
      const theirs = response.body.bookings.find((booking: { roomId: number }) => booking.roomId === roomA);
      expect(mine.isMine).toBe(true);
      expect(theirs.isMine).toBe(false);
    });

    it('the manager also sees the booker and company; members still do not', async () => {
      await book(danaToken, bookingBody(roomA, '10:00', '11:00')).expect(201);
      const managerToken = await loginAs(context.app, 'manager@space.test');

      const asManager = await listBookings(managerToken, DAY).expect(200);
      expect(asManager.body.bookings).toHaveLength(1);
      expect(asManager.body.bookings[0]).toMatchObject({
        isMine: false,
        user: { email: 'dana@acme.test' },
        company: { name: 'Acme' },
      });
      expect(typeof asManager.body.bookings[0].user.id).toBe('number');

      const asMember = await listBookings(noaToken, DAY).expect(200);
      expect(Object.keys(asMember.body.bookings[0]).sort()).toEqual(['endTime', 'id', 'isMine', 'roomId', 'startTime']);
    });

    it('a booking crossing midnight appears on both days', async () => {
      await book(danaToken, {
        roomId: roomA,
        startTime: at(DAY, '23:00'),
        endTime: at(NEXT_DAY, '01:00'),
        idempotencyKey: randomUUID(),
      }).expect(201);

      expect((await listBookings(danaToken, DAY).expect(200)).body.bookings).toHaveLength(1);
      expect((await listBookings(danaToken, NEXT_DAY).expect(200)).body.bookings).toHaveLength(1);
    });

    it('day bounds are Asia/Jerusalem, not UTC', async () => {
      // 00:30 Jerusalem on NEXT_DAY is 22:30 UTC on DAY: it belongs to NEXT_DAY only.
      await book(danaToken, {
        roomId: roomA,
        startTime: at(NEXT_DAY, '00:30'),
        endTime: at(NEXT_DAY, '01:30'),
        idempotencyKey: randomUUID(),
      }).expect(201);

      expect((await listBookings(danaToken, DAY).expect(200)).body.bookings).toHaveLength(0);
      expect((await listBookings(danaToken, NEXT_DAY).expect(200)).body.bookings).toHaveLength(1);
    });

    describe('day bounds on the 2026 Israel DST transition days', () => {
      // These days are in the past, and the API refuses past bookings, so rows are inserted with SQL.
      const insertBooking = async (start: string, end: string) => {
        await context.dataSource.query(
          `INSERT INTO bookings (room_id, user_id, start_time, end_time, idempotency_key) VALUES ($1, $2, $3, $4, $5)`,
          [roomA, danaId, start, end, randomUUID()],
        );
      };
      const idsOn = async (date: string) =>
        ((await listBookings(danaToken, date).expect(200)).body.bookings as { id: number }[]).map(
          (booking) => booking.id,
        );

      it('Friday 27 March 2026 (clocks go forward): the day runs 00:00+02:00 to 24:00+03:00', async () => {
        await insertBooking('2026-03-26T23:00:00+02:00', '2026-03-26T23:59:00+02:00'); // id 1: day before
        await insertBooking('2026-03-27T00:00:00+02:00', '2026-03-27T00:30:00+02:00'); // id 2: first minutes
        await insertBooking('2026-03-27T23:30:00+03:00', '2026-03-28T00:00:00+03:00'); // id 3: last minutes
        await insertBooking('2026-03-28T00:00:00+03:00', '2026-03-28T00:30:00+03:00'); // id 4: day after

        expect((await idsOn('2026-03-27')).sort((a, b) => a - b)).toEqual([2, 3]);
        expect(await idsOn('2026-03-28')).toEqual([4]);
      });

      it('Sunday 25 October 2026 (clocks go back): the day runs 00:00+03:00 to 24:00+02:00', async () => {
        await insertBooking('2026-10-24T23:00:00+03:00', '2026-10-24T23:59:00+03:00'); // id 1: day before
        await insertBooking('2026-10-25T00:00:00+03:00', '2026-10-25T00:30:00+03:00'); // id 2: first minutes
        await insertBooking('2026-10-25T23:30:00+02:00', '2026-10-26T00:00:00+02:00'); // id 3: last minutes
        await insertBooking('2026-10-26T00:00:00+02:00', '2026-10-26T00:30:00+02:00'); // id 4: day after

        expect((await idsOn('2026-10-25')).sort((a, b) => a - b)).toEqual([2, 3]);
        expect(await idsOn('2026-10-24')).toEqual([1]);
      });
    });

    it('requires a valid date → 400', async () => {
      await request(server()).get('/bookings').set('Authorization', `Bearer ${danaToken}`).expect(400);
      await listBookings(danaToken, '15-01-2030').expect(400);
      await listBookings(danaToken, '2030-02-30').expect(400);
    });
  });
  describe('booking.created events', () => {
    let created: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      created = vi.spyOn(context.app.get(BookingEventsPublisher), 'bookingCreated');
    });

    afterEach(() => {
      created.mockRestore();
    });

    it('a new booking publishes exactly one event', async () => {
      const response = await book(danaToken, bookingBody(roomA, '10:00', '11:00')).expect(201);
      expect(created).toHaveBeenCalledTimes(1);
      expect(created.mock.calls[0][0]).toMatchObject({ id: response.body.booking.id });
    });

    it('sequential and concurrent retries publish no extra event', async () => {
      const body = bookingBody(roomA, '10:00', '11:00');
      await book(danaToken, body).expect(201);
      await book(danaToken, body).expect(200);
      expect(created).toHaveBeenCalledTimes(1);

      const concurrent = bookingBody(roomB, '10:00', '11:00');
      await Promise.all([book(danaToken, concurrent), book(danaToken, concurrent)]);
      expect(created).toHaveBeenCalledTimes(2);
    });

    it('rejected bookings (409, 422, 400, 404) publish no event', async () => {
      const body = bookingBody(roomA, '10:00', '11:00');
      await book(danaToken, body).expect(201);
      created.mockClear();

      await book(noaToken, bookingBody(roomA, '10:30', '11:30')).expect(409);
      await book(danaToken, { ...body, endTime: at(DAY, '11:30') }).expect(422);
      await book(danaToken, bookingBody(roomA, '12:00', '16:01')).expect(400);
      await book(danaToken, bookingBody(999_999, '12:00', '13:00')).expect(404);
      expect(created).not.toHaveBeenCalled();
    });
  });
});
