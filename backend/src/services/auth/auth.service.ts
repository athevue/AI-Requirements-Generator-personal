import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import bcrypt from 'bcryptjs';
import type { User } from '../../database/schema/index.js';
import { UsersRepository } from './users.repository.js';

// What the frontend sends
export interface SignupBody {
  email?: unknown;
  username?: unknown;
  password?: unknown;
}

export interface LoginBody {
  identifier?: unknown; // email or username
  password?: unknown;
}

// Whats sent back
export interface PublicUser {
  id: string;
  email: string;
  username: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_PATTERN = /^[a-z0-9_]{3,30}$/;

@Injectable()
export class AuthService {
  constructor(private readonly users: UsersRepository) {}

  async signup(body: SignupBody): Promise<PublicUser> {
    // 1. Clean up and check the input
    const email = text(body.email).trim().toLowerCase();
    const username = text(body.username).trim().toLowerCase();
    const password = text(body.password);

    if (!EMAIL_PATTERN.test(email)) {
      throw new BadRequestException('Enter a valid email address');
    }
    if (!USERNAME_PATTERN.test(username)) {
      throw new BadRequestException(
        'Username must be 3 to 30 letters, numbers, or underscores',
      );
    }
    if (password.length < 8) {
      throw new BadRequestException('Password must be at least 8 characters');
    }

    // 2. Make sure nobody already has this email or username
    const existing = await this.users.findByEmailOrUsername(email, username);
    if (existing) {
      throw new ConflictException(
        'An account with that email or username already exists',
      );
    }

    // 3. Hash the password and save the user
    const passwordHash = await bcrypt.hash(password, 10);
    const user = await this.users.create({ email, username, passwordHash });
    return toPublicUser(user);
  }

  async login(body: LoginBody): Promise<PublicUser> {
    const identifier = text(body.identifier).trim().toLowerCase();
    const password = text(body.password);

    // Look the user up by email or username
    const user = await this.users.findByEmailOrUsername(identifier, identifier);

    // Same message whether the account is missing or the password is wrong
    // so the form can't be used to find out which emails are registered
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new UnauthorizedException('Invalid email/username or password');
    }
    return toPublicUser(user);
  }
}

// Anything that isn't text (missing, a number, an object) becomes ''
function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function toPublicUser(user: User): PublicUser {
  return { id: user.id, email: user.email, username: user.username };
}
