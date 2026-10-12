import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { SESSION_COOKIE, SessionService } from './session.service.js';

// Marks a route that works without logging in (signup, login, logout)
const IS_PUBLIC = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC, true);

// A request that passed the guard, with the signed-in user's id
export interface AuthedRequest extends Request {
  userId: string;
}

// Runs before every route. Rejects requests without a valid session
// unless the route is marked @Public().
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthedRequest>();
    const cookies = request.cookies as Record<string, unknown> | undefined;
    const userId = await this.sessions.userIdFrom(cookies?.[SESSION_COOKIE]);
    if (!userId) {
      throw new UnauthorizedException('Please log in to continue');
    }
    request.userId = userId;
    return true;
  }
}
