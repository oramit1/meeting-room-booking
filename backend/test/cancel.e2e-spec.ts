import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { BookingEventsPublisher } from '../src/events/booking-events.publisher.js';
import { clearBookings, createTestApp, loginAs, type TestContext } from './support/test-app.js';

const DAY = '2030-01-15';
const at = (time: string) => `${DAY}T${time}:00+02:00`;

interface BookingRow {
  status: string;
  cancelled_by: number | null;
  cancelled_at: Date | null;
}

describe('Cancel and My bookings (e2e)', () => {
  let context: TestContext;
  let danaToken: string;
  let noaToken: string;
  let managerToken: string;
  let danaId: number;
  let managerId: number;
  let roomA: number;

  const server = () => context.app.getHttpServer();
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  const createBooking = async (token: string, start = '10:00', end = '11:00'): Promise<number> => {
    const response = await request(server())
      .post('/bookings')
      .set(auth(token))
      .send({ roomId: roomA, startTime: at(start), endTime: at(end), idempotencyKey: randomUUID() })
      .expect(201);
    return (response.body as { booking: { id: number } }).booking.id;
  };
  const cancel = (token: string, bookingId: number) =>
    request(server()).post(`/bookings/${bookingId}/cancel`).set(auth(token));
  const readRow = async (bookingId: number): Promise<BookingRow> =>
    (
      (await context.dataSource.query(
        'SELECT status, cancelled_by, cancelled_at FROM bookings WHERE id = $1',
        [bookingId],
      )) as BookingRow[]
    )[0];

  beforeAll(async () => {
    context = await createTestApp();
    danaToken = await loginAs(context.app, 'dana@acme.test');
    noaToken = await loginAs(context.app, 'noa@globex.test');
    managerToken = await loginAs(context.app, 'manager@space.test');
    const users = (await context.dataSource.query(
      `SELECT id, email FROM users WHERE email IN ('dana@acme.test', 'manager@space.test')`,
    )) as { id: number; email: string }[];
    danaId = users.find((user) => user.email === 'dana@acme.test')?.id ?? Number.NaN;
    managerId = users.find((user) => user.email === 'manager@space.test')?.id ?? Number.NaN;
    const rooms = await request(server()).get('/rooms').set(auth(danaToken));
    roomA = (rooms.body.rooms as { id: number; name: string }[]).find((room) => room.name === 'Room A')?.id ?? Number.NaN;
  });

  beforeEach(async () => {
    await clearBookings(context.dataSource);
  });

  afterAll(async () => {
    await context.app.close();
  });

  it('the owner cancels a future booking → 200, and the slot can be booked again → 201', async () => {
    const bookingId = await createBooking(danaToken);

    const response = await cancel(danaToken, bookingId).expect(200);
    expect(Number.isNaN(Date.parse(response.body.serverTime))).toBe(false);
    expect(response.body.booking).toMatchObject({ id: bookingId, isMine: true });
    expect(Object.keys(response.body.booking)).not.toContain('user');
    expect((await readRow(bookingId)).status).toBe('cancelled');

    await createBooking(noaToken);
  });

  it('cancelling twice → both 200, cancelled_at unchanged by the second call', async () => {
    const bookingId = await createBooking(danaToken);

    await cancel(danaToken, bookingId).expect(200);
    const afterFirst = await readRow(bookingId);
    await cancel(danaToken, bookingId).expect(200);
    const afterSecond = await readRow(bookingId);

    expect(afterSecond.cancelled_at?.getTime()).toBe(afterFirst.cancelled_at?.getTime());
  });

  it("a member cancelling another user's booking → 403, booking stays active", async () => {
    const bookingId = await createBooking(danaToken);

    await cancel(noaToken, bookingId).expect(403);
    expect((await readRow(bookingId)).status).toBe('active');
  });

  it("the manager cancels another user's booking → 200, and the owner sees cancelledByManager", async () => {
    const bookingId = await createBooking(danaToken);

    const response = await cancel(managerToken, bookingId).expect(200);
    expect(response.body.booking.user).toMatchObject({ id: danaId, email: 'dana@acme.test' });
    expect((await readRow(bookingId)).cancelled_by).toBe(managerId);

    const mine = await request(server()).get('/bookings/me').set(auth(danaToken)).expect(200);
    const row = (mine.body.bookings as { id: number }[]).find((booking) => booking.id === bookingId);
    expect(row).toMatchObject({ status: 'cancelled', cancelledByManager: true });
    expect(JSON.stringify(mine.body)).not.toContain('manager@space.test');
  });

  it('cancelling a booking that already started → 400 (inserted directly with SQL)', async () => {
    const rows = (await context.dataSource.query(
      `INSERT INTO bookings (room_id, user_id, start_time, end_time, idempotency_key)
       VALUES ($1, $2, now() - interval '30 minutes', now() + interval '30 minutes', $3) RETURNING id`,
      [roomA, danaId, randomUUID()],
    )) as { id: number }[];
    const bookingId = rows[0].id;

    const response = await cancel(danaToken, bookingId).expect(400);
    expect(response.body.message).toBe("This booking has already started and can't be cancelled");
    await cancel(managerToken, bookingId).expect(400);
    expect((await readRow(bookingId)).status).toBe('active');
  });

  it('an unknown booking id → 404, a non-numeric id → 400', async () => {
    await cancel(danaToken, 999_999).expect(404);
    await request(server()).post('/bookings/abc/cancel').set(auth(danaToken)).expect(400);
  });

  it('concurrent cancel by the owner and the manager → both 200, cancelled exactly once', async () => {
    const bookingId = await createBooking(danaToken);

    const responses = await Promise.all([cancel(danaToken, bookingId), cancel(managerToken, bookingId)]);

    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    const row = await readRow(bookingId);
    expect(row.status).toBe('cancelled');
    expect([danaId, managerId]).toContain(row.cancelled_by);
  });

  it('GET /bookings/me lists own bookings newest first with room names, active and cancelled', async () => {
    const early = await createBooking(danaToken, '09:00', '10:00');
    const late = await createBooking(danaToken, '12:00', '13:00');
    await createBooking(noaToken, '14:00', '15:00');
    await cancel(danaToken, early).expect(200);

    const response = await request(server()).get('/bookings/me').set(auth(danaToken)).expect(200);

    expect(Number.isNaN(Date.parse(response.body.serverTime))).toBe(false);
    expect(response.body.bookings).toEqual([
      expect.objectContaining({ id: late, roomName: 'Room A', status: 'active', cancelledByManager: false }),
      expect.objectContaining({ id: early, status: 'cancelled', cancelledByManager: false }),
    ]);
    for (const booking of response.body.bookings) {
      expect(Object.keys(booking).sort()).toEqual(
        ['cancelledByManager', 'endTime', 'id', 'roomId', 'roomName', 'startTime', 'status'].sort(),
      );
    }
  });
  describe('booking.cancelled events', () => {
    let cancelled: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      cancelled = vi.spyOn(context.app.get(BookingEventsPublisher), 'bookingCancelled');
    });

    afterEach(() => {
      cancelled.mockRestore();
    });

    it('cancelling twice publishes exactly one event', async () => {
      const bookingId = await createBooking(danaToken);

      await cancel(danaToken, bookingId).expect(200);
      await cancel(danaToken, bookingId).expect(200);

      expect(cancelled).toHaveBeenCalledTimes(1);
      expect(cancelled.mock.calls[0][0]).toMatchObject({ id: bookingId, status: 'cancelled' });
    });

    it('concurrent cancel by the owner and the manager publishes exactly one event', async () => {
      const bookingId = await createBooking(danaToken);

      await Promise.all([cancel(danaToken, bookingId), cancel(managerToken, bookingId)]);

      expect(cancelled).toHaveBeenCalledTimes(1);
    });

    it('refused cancels (403, 404) publish no event', async () => {
      const bookingId = await createBooking(danaToken);

      await cancel(noaToken, bookingId).expect(403);
      await cancel(danaToken, 999_999).expect(404);

      expect(cancelled).not.toHaveBeenCalled();
    });
  });
});
