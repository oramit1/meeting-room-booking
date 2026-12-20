import type { Request } from 'express';
import type { UserRole } from '../database/entities/user.entity.js';

/** Claims carried in the JWT. Role is read at login; a DB change applies at the next login. */
export interface JwtPayload {
  sub: number;
  role: UserRole;
  companyId: number | null;
}

export interface AuthenticatedUser {
  id: number;
  role: UserRole;
  companyId: number | null;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}
