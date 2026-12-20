import type { EntityManager } from 'typeorm';

/** Inserts the reference data. Idempotent: every insert uses ON CONFLICT DO NOTHING. */
export async function seedReferenceData(manager: EntityManager): Promise<void> {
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
}
