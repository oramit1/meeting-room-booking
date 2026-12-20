import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User, type UserRole } from '../database/entities/user.entity.js';
import type { JwtPayload } from './authenticated-user.js';

export interface PublicUser {
  id: number;
  email: string;
  role: UserRole;
  companyId: number | null;
}

export interface LoginResult {
  token: string;
  user: PublicUser;
}

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User) private readonly userRepository: Repository<User>,
    private readonly jwtService: JwtService,
  ) {}

  /** `email` arrives already trimmed and lowercased by LoginDto. */
  async login(email: string): Promise<LoginResult> {
    const user = await this.userRepository.findOneBy({ email });
    if (!user) {
      throw new UnauthorizedException('Unknown email');
    }
    const payload: JwtPayload = { sub: user.id, role: user.role, companyId: user.companyId };
    return { token: await this.jwtService.signAsync(payload), user: toPublicUser(user) };
  }

  async getUser(userId: number): Promise<PublicUser> {
    const user = await this.userRepository.findOneBy({ id: userId });
    if (!user) {
      // The token is valid but the user no longer exists.
      throw new UnauthorizedException();
    }
    return toPublicUser(user);
  }
}

function toPublicUser(user: User): PublicUser {
  return { id: user.id, email: user.email, role: user.role, companyId: user.companyId };
}
