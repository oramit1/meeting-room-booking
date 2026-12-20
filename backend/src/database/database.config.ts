import { join } from 'node:path';
import type { DataSourceOptions } from 'typeorm';
import { Booking } from './entities/booking.entity.js';
import { Company } from './entities/company.entity.js';
import { Room } from './entities/room.entity.js';
import { User } from './entities/user.entity.js';

/** The Postgres branch of TypeORM's options union, so callers can override fields like `database`. */
export type PostgresDataSourceOptions = Extract<DataSourceOptions, { type: 'postgres' }>;

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable ${name}`);
  }
  return value;
}

/**
 * Single source of DB settings for both the Nest app and the TypeORM CLI, so they can't drift.
 * A function (not a constant) so env is read only after it has been loaded.
 */
export function buildDataSourceOptions(): PostgresDataSourceOptions {
  return {
    type: 'postgres',
    host: requireEnv('DATABASE_HOST'),
    port: Number(requireEnv('DATABASE_PORT')),
    username: requireEnv('DATABASE_USER'),
    password: requireEnv('DATABASE_PASSWORD'),
    database: requireEnv('DATABASE_NAME'),
    entities: [Company, User, Room, Booking],
    // Migrations only ever run from the compiled build, so this matches the emitted .js files.
    migrations: [join(import.meta.dirname, 'migrations', '*.js')],
    synchronize: false,
    // Fail fast when the DB is unreachable, so /health can report 503 instead of hanging.
    connectTimeoutMS: 5000,
  };
}
