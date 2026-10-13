import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { CookieOptions } from 'express';

// The browser keeps the signed-in session in this cookie
export const SESSION_COOKIE = 'session';

const SESSION_DAYS = 7;

// httpOnly so page scripts can't read the token
export const SESSION_COOKIE_OPTIONS: CookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000,
};

// Creates and checks the signed session tokens stored in the cookie
@Injectable()
export class SessionService {
  constructor(private readonly jwt: JwtService) {}

  create(userId: string): Promise<string> {
    return this.jwt.signAsync(
      { sub: userId },
      { expiresIn: `${SESSION_DAYS}d` },
    );
  }

  // The user id inside a valid token, or null if it's missing, forged, or expired
  async userIdFrom(token: unknown): Promise<string | null> {
    if (typeof token !== 'string' || !token) return null;
    try {
      const payload = await this.jwt.verifyAsync<{ sub?: unknown }>(token);
      return typeof payload.sub === 'string' ? payload.sub : null;
    } catch {
      return null;
    }
  }
}
