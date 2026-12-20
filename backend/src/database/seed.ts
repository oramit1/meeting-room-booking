import appDataSource from './data-source.js';

// Idempotent: every insert uses ON CONFLICT DO NOTHING, so running the seed twice is safe.
async function seed(): Promise<void> {
  await appDataSource.initialize();
  try {
    await appDataSource.transaction(async (manager) => {
      await manager.query(
        `INSERT INTO companies (name) VALUES ('Acme'), ('Globex') ON CONFLICT DO NOTHING`,
      );

      await manager.query(`
        INSERT INTO users (email, company_id, role) VALUES
          ('manager@space.test', NULL, 'manager'),
          ('dana@acme.test',   (SELECT id FROM companies WHERE name = 'Acme'),   'member'),
          ('yossi@acme.test',  (SELECT id FROM companies WHERE name = 'Acme'),   'member'),
          ('noa@globex.test',  (SELECT id FROM companies WHERE name = 'Globex'), 'member')
        ON CONFLICT DO NOTHING
      `);

      await manager.query(
        `INSERT INTO rooms (name) VALUES ('Room A'), ('Room B'), ('Room C'), ('Room D') ON CONFLICT DO NOTHING`,
      );
    });
    console.log('Seed completed');
  } finally {
    await appDataSource.destroy();
  }
}

await seed();
