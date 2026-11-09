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
  disabled: boolean;
  createdAt: Date;
}

// Account rules:
// - Admins and root can change a regular user's role to admin.
// - Only root can change an admin's role back to user.
// - Admins and root can disable or enable regular users.
// - An account can't be an admin and disabled at the same time: admins
//   can't be disabled, and disabled accounts can't be made admins.
// - Root can never be changed or disabled.
// Disabling keeps the account and its data; it just can't sign in.
@Injectable()
export class AdminService {
  constructor(private readonly users: UsersRepository) {}

  async listAccounts(): Promise<AccountSummary[]> {
    return (await this.users.listAll()).map(toSummary);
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
    if (target.role === role) {
      return toSummary(target);
    }
    if (target.role === 'admin' && actor.role !== 'root') {
      throw new ForbiddenException('Only root can change an administrator');
    }
    if (role === 'admin' && target.disabledAt) {
      throw new BadRequestException(
        'Enable the account before making it an admin',
      );
    }
    return toSummary(await this.users.updateRole(target.id, role));
  }

  async setDisabled(
    actor: Actor,
    targetId: string,
    disabled: unknown,
  ): Promise<AccountSummary> {
    if (typeof disabled !== 'boolean') {
      throw new BadRequestException('disabled must be true or false');
    }
    const target = await this.findTarget(targetId);
    if (target.role === 'admin' && actor.role !== 'root') {
      throw new ForbiddenException('Only root can change an administrator');
    }
    if (disabled && target.role === 'admin') {
      throw new BadRequestException(
        "Admins can't be disabled. Change the role to User first.",
      );
    }
    // Already in the requested state: nothing to change
    if (Boolean(target.disabledAt) === disabled) {
      return toSummary(target);
    }
    return toSummary(
      await this.users.setDisabledAt(target.id, disabled ? new Date() : null),
    );
  }

  // The account being changed. Root is protected from every change.
  private async findTarget(id: string): Promise<User> {
    const target = await this.users.findById(id);
    if (!target) {
      throw new NotFoundException('Account not found');
    }
    if (target.role === 'root') {
      throw new ForbiddenException('The root account cannot be changed');
    }
    return target;
  }
}

function toSummary(
  user: Pick<User, 'id' | 'email' | 'role' | 'disabledAt' | 'createdAt'>,
): AccountSummary {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    disabled: user.disabledAt !== null,
    createdAt: user.createdAt,
  };
}
