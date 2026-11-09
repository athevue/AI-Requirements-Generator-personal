import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import bcrypt from 'bcryptjs';
import type { User } from '../../database/schema/index.js';
import { EMAIL_PATTERN, unmetPasswordRules } from './auth-rules.js';
import { UsersRepository } from './users.repository.js';

// What the frontend sends (same shape for signup and login)
export interface AuthBody {
  email?: unknown;
  password?: unknown;
}

// Whats sent back
export interface PublicUser {
  id: string;
  email: string;
  role: User['role'];
}

@Injectable()
export class AuthService {
  constructor(private readonly users: UsersRepository) {}

  async signup(body: AuthBody): Promise<PublicUser> {
    // 1. Clean up and check the input
    const email = text(body.email).trim().toLowerCase();
    const password = text(body.password);

    if (!EMAIL_PATTERN.test(email)) {
      throw new BadRequestException('Enter a valid email address');
    }
    const unmet = unmetPasswordRules(password);
    if (unmet.length > 0) {
      const missing = unmet.map((rule) => rule.label.toLowerCase());
      throw new BadRequestException(`Password needs: ${missing.join(', ')}`);
    }

    // 2. Make sure nobody already has this email.
    // `field` tells the signup page which box to show the message under.
    if (await this.users.findByEmail(email)) {
      throw new ConflictException({
        statusCode: 409,
        field: 'email',
        message: 'This email is already registered',
      });
    }

    // 3. Hash the password and save the user
    const passwordHash = await bcrypt.hash(password, 10);
    const user = await this.users.create({ email, passwordHash });
    return toPublicUser(user);
  }

  async login(body: AuthBody): Promise<PublicUser> {
    const email = text(body.email).trim().toLowerCase();
    const password = text(body.password);

    const user = await this.users.findByEmail(email);

    // Same message whether the account is missing or the password is wrong
    // so the form can't be used to find out which emails are registered
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new UnauthorizedException('Invalid email or password');
    }
    // Only said after the right password, so it doesn't reveal accounts
    if (user.disabledAt) {
      throw new ForbiddenException(
        'This account has been disabled. Contact an administrator.',
      );
    }
    return toPublicUser(user);
  }

  // The signed-in user, for restoring the session when the page reloads
  async me(userId: string): Promise<PublicUser> {
    const user = await this.users.findById(userId);
    if (!user || user.disabledAt) {
      throw new UnauthorizedException('Please log in to continue');
    }
    return toPublicUser(user);
  }
}

// Anything that isn't text (missing, a number, an object) becomes ''
function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function toPublicUser(user: User): PublicUser {
  return { id: user.id, email: user.email, role: user.role };
}
