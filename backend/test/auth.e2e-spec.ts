import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { createTestApp, loginAs, type TestContext } from './support/test-app.js';

describe('Auth (e2e)', () => {
  let context: TestContext;

  beforeAll(async () => {
    context = await createTestApp();
  });

  afterAll(async () => {
    await context.app.close();
  });

  const server = () => context.app.getHttpServer();

  it('logs in a known user and returns a token and the user', async () => {
    const response = await request(server()).post('/auth/login').send({ email: 'dana@acme.test' }).expect(200);

    expect(typeof response.body.token).toBe('string');
    expect(response.body.user).toMatchObject({ email: 'dana@acme.test', role: 'member' });
    expect(typeof response.body.user.companyId).toBe('number');
  });

  it('login is case-insensitive and ignores surrounding spaces', async () => {
    const response = await request(server()).post('/auth/login').send({ email: '  Dana@ACME.test ' }).expect(200);
    expect(response.body.user.email).toBe('dana@acme.test');
  });

  it('rejects an unknown email with 401', async () => {
    await request(server()).post('/auth/login').send({ email: 'nobody@acme.test' }).expect(401);
  });

  it('rejects a malformed email with 400', async () => {
    await request(server()).post('/auth/login').send({ email: 'not-an-email' }).expect(400);
  });

  it('GET /auth/me returns the current user', async () => {
    const token = await loginAs(context.app, 'manager@space.test');
    const response = await request(server()).get('/auth/me').set('Authorization', `Bearer ${token}`).expect(200);
    expect(response.body).toMatchObject({ email: 'manager@space.test', role: 'manager', companyId: null });
  });

  it('rejects requests without a token with 401', async () => {
    await request(server()).get('/auth/me').expect(401);
    await request(server()).get('/rooms').expect(401);
    await request(server()).get('/bookings?date=2030-01-15').expect(401);
  });

  it('rejects a garbage token with 401', async () => {
    await request(server()).get('/rooms').set('Authorization', 'Bearer not.a.jwt').expect(401);
  });

  it('rejects an expired token with 401, while the same claims with a valid expiry pass', async () => {
    const jwt = context.app.get(JwtService);
    const users = (await context.dataSource.query(
      `SELECT id FROM users WHERE email = 'dana@acme.test'`,
    )) as { id: number }[];
    const claims = { sub: users[0].id, role: 'member', companyId: null };

    const expired = jwt.sign(claims, { expiresIn: -60 });
    await request(server()).get('/auth/me').set('Authorization', `Bearer ${expired}`).expect(401);

    const valid = jwt.sign(claims);
    await request(server()).get('/auth/me').set('Authorization', `Bearer ${valid}`).expect(200);
  });

  it('rejects a token signed with another secret with 401', async () => {
    const forged = new JwtService({ secret: 'not-the-real-secret' }).sign({ sub: 1, role: 'manager', companyId: null });
    await request(server()).get('/rooms').set('Authorization', `Bearer ${forged}`).expect(401);
  });

  it('GET /rooms lists rooms sorted by name, with serverTime', async () => {
    const token = await loginAs(context.app, 'dana@acme.test');
    const response = await request(server()).get('/rooms').set('Authorization', `Bearer ${token}`).expect(200);

    expect(Number.isNaN(Date.parse(response.body.serverTime))).toBe(false);
    expect(response.body.rooms.map((room: { name: string }) => room.name)).toEqual([
      'Room A',
      'Room B',
      'Room C',
      'Room D',
    ]);
  });
});
