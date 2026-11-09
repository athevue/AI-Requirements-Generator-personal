import {
  boolean,
  index,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { users } from './users.js';

// Null summaries identify older metadata-only history; prototype tables stay untouched.
export const generationHistory = pgTable(
  'generation_history',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 160 }).notNull(),
    titleCustomized: boolean('title_customized').notNull().default(false),
    sourceName: varchar('source_name', { length: 255 }).notNull(),
    summary: text('summary'),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('generation_history_user_updated_id_idx').on(
      table.userId,
      table.updatedAt,
      table.id,
    ),
  ],
);
