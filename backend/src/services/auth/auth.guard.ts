import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { User } from '../../database/schema/index.js';
import { SESSION_COOKIE, SessionService } from './session.service.js';
import { UsersRepository } from './users.repository.js';

// Marks a route that works without logging in (signup, login, logout)
const IS_PUBLIC = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC, true);

// Limits a route to these roles, for example @Roles('admin', 'root')
export type Role = User['role'];
const ROLES = 'roles';
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);

// A request that passed the guard, with the signed-in user's id and role
export interface AuthedRequest extends Request {
  userId: string;
  userRole: Role;
}

// Runs before every route. Rejects requests without a valid session
// unless the route is marked @Public(), and checks @Roles() when present.
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
    private readonly users: UsersRepository,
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
    // Look the account up every time, so a disabled account or a removed
    // role stops working right away instead of when the cookie expires
    const user = userId ? await this.users.findById(userId) : undefined;
    if (!user || user.disabledAt) {
      throw new UnauthorizedException('Please log in to continue');
    }
    request.userId = user.id;
    request.userRole = user.role;

    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (roles && !roles.includes(user.role)) {
      throw new ForbiddenException('You do not have permission to do this');
    }
    return true;
  }
}
