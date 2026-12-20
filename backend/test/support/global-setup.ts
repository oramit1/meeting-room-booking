import { DataSource } from 'typeorm';
import { buildDataSourceOptions } from '../../src/database/database.config.js';
import { InitialSchema1766232000000 } from '../../src/database/migrations/1766232000000-InitialSchema.js';
import { seedReferenceData } from '../../src/database/seed-data.js';
import { useTestDatabaseEnv } from './test-env.js';

/** Runs once before all e2e files: creates the test DB if missing, migrates and seeds it. */
export default async function globalSetup(): Promise<void> {
  const testDatabase = useTestDatabaseEnv();
  await createDatabaseIfMissing(testDatabase);

  const dataSource = new DataSource({
    ...buildDataSourceOptions(),
    // Tests run from TypeScript sources, so the compiled-.js migrations glob doesn't apply here.
    migrations: [InitialSchema1766232000000],
  });
  await dataSource.initialize();
  try {
    await dataSource.runMigrations();
    await dataSource.transaction((manager) => seedReferenceData(manager));
  } finally {
    await dataSource.destroy();
  }
}

async function createDatabaseIfMissing(databaseName: string): Promise<void> {
  // CREATE DATABASE can't run against the target DB itself, so connect to the maintenance DB.
  const maintenance = new DataSource({
    ...buildDataSourceOptions(),
    database: 'postgres',
    entities: [],
    migrations: [],
  });
  await maintenance.initialize();
  try {
    const existing: unknown[] = await maintenance.query('SELECT 1 FROM pg_database WHERE datname = $1', [
      databaseName,
    ]);
    if (existing.length === 0) {
      // Identifiers can't be bound as parameters; the name comes from our own env and is quoted.
      await maintenance.query(`CREATE DATABASE "${databaseName.replaceAll('"', '""')}"`);
    }
  } finally {
    await maintenance.destroy();
  }
}
