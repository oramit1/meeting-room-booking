import { QueryFailedError } from 'typeorm';

export const UNIQUE_VIOLATION = '23505';
export const EXCLUSION_VIOLATION = '23P01';

/** The SQLSTATE of a failed query. TypeORM exposes it on driverError or directly, depending on version. */
export function getPostgresErrorCode(error: unknown): string | undefined {
  if (!(error instanceof QueryFailedError)) {
    return undefined;
  }
  const driverError: unknown = error.driverError;
  if (hasCode(driverError)) {
    return driverError.code;
  }
  return hasCode(error) ? error.code : undefined;
}

function hasCode(value: unknown): value is { code: string } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'code' in value &&
    typeof (value as { code: unknown }).code === 'string'
  );
}
