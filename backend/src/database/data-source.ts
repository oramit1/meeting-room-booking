import { DataSource } from 'typeorm';
import { buildDataSourceOptions } from './database.config.js';

// Used by the TypeORM CLI and the seed script; env comes from `node --env-file=.env`.
// The CLI requires exactly one DataSource export, so this is the only one.
export default new DataSource(buildDataSourceOptions());
