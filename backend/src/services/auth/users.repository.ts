import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { asc, eq } from 'drizzle-orm';
import type { Database } from '../../database/database.types.js';
import { users, type NewUser, type User } from '../../database/schema/index.js';

// The only place that reads or writes the users table
@Injectable()
export class UsersRepository {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  // Finds the user with this email (used by signup and login)
  async findByEmail(email: string): Promise<User | undefined> {
    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    return user;
  }

  async findById(id: string): Promise<User | undefined> {
    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.id, id))
      .limit(1);
    return user;
  }

  async create(user: NewUser): Promise<User> {
    const [created] = await this.db.insert(users).values(user).returning();
    return created;
  }

  // Every account, including disabled ones, oldest first (Account Management page)
  listAll() {
    return this.db
      .select({
        id: users.id,
        email: users.email,
        role: users.role,
        disabledAt: users.disabledAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(asc(users.createdAt));
  }

  async updateRole(id: string, role: User['role']): Promise<User> {
    const [updated] = await this.db
      .update(users)
      .set({ role })
      .where(eq(users.id, id))
      .returning();
    return updated;
  }

  // Disables (a date) or enables (null) an account. The row and its data stay.
  async setDisabledAt(id: string, disabledAt: Date | null): Promise<User> {
    const [updated] = await this.db
      .update(users)
      .set({ disabledAt })
      .where(eq(users.id, id))
      .returning();
    return updated;
  }
}
