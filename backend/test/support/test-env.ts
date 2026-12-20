import { existsSync } from 'node:fs';

const SWITCHED_MARKER = 'E2E_TEST_DATABASE_ACTIVE';

/**
 * Points DATABASE_NAME at DATABASE_NAME_TEST before anything connects, and refuses to run if the
 * two are the same, so e2e tests can never touch the dev database. Safe to call more than once.
 */
export function useTestDatabaseEnv(): string {
  if (existsSync('.env')) {
    // Does not override variables already set in the environment.
    process.loadEnvFile('.env');
  }
  const testDatabase = process.env.DATABASE_NAME_TEST;
  if (!testDatabase) {
    throw new Error('DATABASE_NAME_TEST must be set for e2e tests');
  }
  if (process.env[SWITCHED_MARKER] !== 'true') {
    if (process.env.DATABASE_NAME === testDatabase) {
      throw new Error('DATABASE_NAME_TEST must differ from DATABASE_NAME (the dev database)');
    }
    process.env.DATABASE_NAME = testDatabase;
    process.env[SWITCHED_MARKER] = 'true';
  }
  return testDatabase;
}
