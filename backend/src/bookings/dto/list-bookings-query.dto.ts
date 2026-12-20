import { IsISO8601, Matches } from 'class-validator';

export class ListBookingsQueryDto {
  // The regex fixes the shape; IsISO8601 strict rejects impossible dates such as 2026-02-30.
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must be in YYYY-MM-DD format' })
  @IsISO8601({ strict: true }, { message: 'date must be a valid calendar date' })
  date: string;
}
