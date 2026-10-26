import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { desc, eq } from 'drizzle-orm';
import type { Database } from '../../database/database.types.js';
import { generationHistory } from '../../database/schema/index.js';

@Injectable()
export class GenerationHistoryRepository {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  async create(userId: string, title: string, sourceName: string) {
    const [entry] = await this.db
      .insert(generationHistory)
      .values({ userId, title, sourceName })
      .returning({
        id: generationHistory.id,
        title: generationHistory.title,
        sourceName: generationHistory.sourceName,
        updatedAt: generationHistory.updatedAt,
      });
    return entry;
  }

  list(userId: string, page: number, pageSize: number) {
    return this.db
      .select({
        id: generationHistory.id,
        title: generationHistory.title,
        sourceName: generationHistory.sourceName,
        updatedAt: generationHistory.updatedAt,
      })
      .from(generationHistory)
      .where(eq(generationHistory.userId, userId))
      .orderBy(desc(generationHistory.updatedAt), desc(generationHistory.id))
      .limit(pageSize + 1)
      .offset((page - 1) * pageSize);
  }
}
