import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { eq, or } from 'drizzle-orm';
import type { Database } from '../../database/database.types.js';
import { users, type NewUser, type User } from '../../database/schema/index.js';

// The only place that reads or writes the users table
@Injectable()
export class UsersRepository {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  // Finds a user whose email OR username matches (used by signup and login)
  async findByEmailOrUsername(
    email: string,
    username: string,
  ): Promise<User | undefined> {
    const [user] = await this.db
      .select()
      .from(users)
      .where(or(eq(users.email, email), eq(users.username, username)))
      .limit(1);
    return user;
  }

  async create(user: NewUser): Promise<User> {
    const [created] = await this.db.insert(users).values(user).returning();
    return created;
  }
}
