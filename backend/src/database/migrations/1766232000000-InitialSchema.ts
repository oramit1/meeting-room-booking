import type { MigrationInterface, QueryRunner } from 'typeorm';

// Hand-written from architecture.md §6. Do not replace with a generated migration.
export class InitialSchema1766232000000 implements MigrationInterface {
  name = 'InitialSchema1766232000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Required by the no_overlap EXCLUDE constraint (gist index on an integer column).
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS btree_gist`);

    await queryRunner.query(`
      CREATE TABLE companies (
        id          SERIAL PRIMARY KEY,
        name        TEXT NOT NULL UNIQUE
      )
    `);

    await queryRunner.query(`
      CREATE TABLE users (
        id          SERIAL PRIMARY KEY,
        email       TEXT NOT NULL UNIQUE CHECK (email = lower(email)),
        company_id  INT REFERENCES companies(id),
        role        TEXT NOT NULL CHECK (role IN ('member', 'manager')),
        CONSTRAINT member_has_company CHECK (role = 'manager' OR company_id IS NOT NULL)
      )
    `);

    await queryRunner.query(`
      CREATE TABLE rooms (
        id          SERIAL PRIMARY KEY,
        name        TEXT NOT NULL UNIQUE
      )
    `);

    await queryRunner.query(`
      CREATE TABLE bookings (
        id               SERIAL PRIMARY KEY,
        room_id          INT NOT NULL REFERENCES rooms(id),
        user_id          INT NOT NULL REFERENCES users(id),
        start_time       TIMESTAMPTZ NOT NULL,
        end_time         TIMESTAMPTZ NOT NULL,
        status           TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
        cancelled_by     INT REFERENCES users(id),
        cancelled_at     TIMESTAMPTZ,
        idempotency_key  UUID NOT NULL,
        created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),

        CONSTRAINT end_after_start   CHECK (end_time > start_time),
        CONSTRAINT max_four_hours    CHECK (end_time - start_time <= INTERVAL '4 hours'),
        CONSTRAINT unique_idempotency UNIQUE (user_id, idempotency_key),
        CONSTRAINT no_overlap EXCLUDE USING gist (
          room_id WITH =,
          tstzrange(start_time, end_time, '[)') WITH &&
        ) WHERE (status = 'active')
      )
    `);

    await queryRunner.query(`CREATE INDEX idx_bookings_user_start ON bookings (user_id, start_time)`);
    await queryRunner.query(`CREATE INDEX idx_bookings_start ON bookings (start_time)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX idx_bookings_start`);
    await queryRunner.query(`DROP INDEX idx_bookings_user_start`);
    await queryRunner.query(`DROP TABLE bookings`);
    await queryRunner.query(`DROP TABLE rooms`);
    await queryRunner.query(`DROP TABLE users`);
    await queryRunner.query(`DROP TABLE companies`);
    // The btree_gist extension is intentionally left installed: it is database-wide and harmless.
  }
}
