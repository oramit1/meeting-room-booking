import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';

export interface TestContext {
  app: INestApplication<App>;
  dataSource: DataSource;
}

export async function createTestApp(): Promise<TestContext> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>();
  configureApp(app);
  // Listen on a real port so concurrent requests hit one server, like real clients.
  await app.listen(0);
  return { app, dataSource: app.get(DataSource) };
}

export async function clearBookings(dataSource: DataSource): Promise<void> {
  await dataSource.query('TRUNCATE bookings RESTART IDENTITY');
}

export async function loginAs(app: INestApplication<App>, email: string): Promise<string> {
  const response = await request(app.getHttpServer()).post('/auth/login').send({ email }).expect(200);
  return (response.body as { token: string }).token;
}
