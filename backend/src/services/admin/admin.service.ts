import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { User } from '../../database/schema/index.js';
import type { Role } from '../auth/auth.guard.js';
import { UsersRepository } from '../auth/users.repository.js';

// Who is asking (the signed-in admin or root)
export interface Actor {
  id: string;
  role: Role;
}

// What the Account Management page sees about an account
export interface AccountSummary {
  id: string;
  email: string;
  role: Role;
  createdAt: Date;
}

// Account rules:
// - Admins and root can promote regular users to admin.
// - Only root can turn an admin back into a regular user.
// - Admins and root can delete regular users; admins must be demoted first.
// - Root can never be changed or deleted.
@Injectable()
export class AdminService {
  constructor(private readonly users: UsersRepository) {}

  listAccounts(): Promise<AccountSummary[]> {
    return this.users.listActive();
  }

  async changeRole(
    actor: Actor,
    targetId: string,
    role: unknown,
  ): Promise<AccountSummary> {
    if (role !== 'admin' && role !== 'user') {
      throw new BadRequestException('Role must be admin or user');
    }
    const target = await this.findTarget(targetId);

    if (role === 'admin' && target.role !== 'user') {
      throw new BadRequestException('Only regular users can be promoted');
    }
    if (role === 'user') {
      if (target.role !== 'admin') {
        throw new BadRequestException('This account is not an administrator');
      }
      if (actor.role !== 'root') {
        throw new ForbiddenException(
          'Only root can remove administrator privileges',
        );
      }
    }
    return toSummary(await this.users.updateRole(target.id, role));
  }

  async deleteAccount(targetId: string): Promise<void> {
    const target = await this.findTarget(targetId);
    if (target.role !== 'user') {
      throw new ForbiddenException(
        'Only regular user accounts can be deleted. Remove administrator privileges first.',
      );
    }
    await this.users.softDelete(target.id);
  }

  // The account being changed. Root is protected from every change.
  private async findTarget(id: string): Promise<User> {
    const target = await this.users.findById(id);
    if (!target || target.deletedAt) {
      throw new NotFoundException('Account not found');
    }
    if (target.role === 'root') {
      throw new ForbiddenException('The root account cannot be changed');
    }
    return target;
  }
}

function toSummary(user: User): AccountSummary {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
  };
}
