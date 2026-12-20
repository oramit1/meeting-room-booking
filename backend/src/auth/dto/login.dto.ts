import { Transform } from 'class-transformer';
import { IsEmail, MaxLength } from 'class-validator';

export class LoginDto {
  // Normalized before validation so login is case-insensitive and ignores stray spaces.
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(320)
  email: string;
}
