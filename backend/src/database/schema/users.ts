import { pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

// Accounts created through the signup page.
// Email and username are stored lowercase so uniqueness is case insensitive.
export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: varchar('email', { length: 254 }).notNull().unique(),
  username: varchar('username', { length: 30 }).notNull().unique(),
  // DOES NOT store the plain password, only the scrypt hash from PasswordService
  passwordHash: text('password_hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
