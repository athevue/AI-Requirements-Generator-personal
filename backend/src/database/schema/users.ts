import {
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

// Admins manage regular accounts. Root is the one account created during
// setup; it signs in with a username and can't be demoted or disabled.
export const userRole = pgEnum('user_role', ['user', 'admin', 'root']);

// Accounts created through the signup page, plus the root account.
// Email is stored lowercase so uniqueness is case insensitive.
export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  // Lowercase email, or root's setup username
  email: varchar('email', { length: 254 }).notNull().unique(),
  // DOES NOT store the plain password, only its bcrypt hash
  passwordHash: text('password_hash').notNull(),
  role: userRole('role').notNull().default('user'),
  // Set when an admin disables the account; cleared when it's enabled again.
  // A disabled account keeps its data but can't sign in.
  disabledAt: timestamp('disabled_at', { withTimezone: true }),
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
