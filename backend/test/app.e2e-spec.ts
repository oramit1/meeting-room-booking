import request from 'supertest';
import { createTestApp, type TestContext } from './support/test-app.js';

describe('Health (e2e)', () => {
  let context: TestContext;

  beforeAll(async () => {
    context = await createTestApp();
  });

  afterAll(async () => {
    await context.app.close();
  });

  it('GET /health is public and reports the DB as up', async () => {
    const response = await request(context.app.getHttpServer()).get('/health').expect(200);
    expect(response.body).toMatchObject({ status: 'ok', db: 'up' });
  });
});
