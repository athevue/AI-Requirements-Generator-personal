import { Module } from '@nestjs/common';
import { DrizzleModule } from '@nestjs/drizzle';
import { drizzle } from 'drizzle-orm/node-postgres';
import { getDatabaseUrl } from './database.config.js';
import * as schema from './schema/index.js';

@Module({
  imports: [
    DrizzleModule.forRootAsync<typeof drizzle>({
      useFactory: () => ({
        drizzle,
        connection: {
          connectionString: getDatabaseUrl(),
          max: 10,
          connectionTimeoutMillis: 5_000,
          idleTimeoutMillis: 30_000,
        },
        schema,
      }),
    }),
  ],
  exports: [DrizzleModule],
})
export class DatabaseModule {}
