import { IsInt, IsISO8601, IsUUID, Matches, Min } from 'class-validator';

// Requires an explicit offset or Z: an offset-less time is ambiguous across time zones.
const ISO_WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$/;
const OFFSET_MESSAGE = 'must be an ISO 8601 date-time with an offset or Z, e.g. 2026-12-20T10:00:00+02:00';

export class CreateBookingDto {
  @IsInt()
  @Min(1)
  roomId: number;

  @Matches(ISO_WITH_OFFSET, { message: `startTime ${OFFSET_MESSAGE}` })
  @IsISO8601({ strict: true })
  startTime: string;

  @Matches(ISO_WITH_OFFSET, { message: `endTime ${OFFSET_MESSAGE}` })
  @IsISO8601({ strict: true })
  endTime: string;

  @IsUUID()
  idempotencyKey: string;
}
