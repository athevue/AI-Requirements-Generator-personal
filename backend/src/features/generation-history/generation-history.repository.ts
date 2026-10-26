import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, desc, eq, isNotNull } from 'drizzle-orm';
import type { Database } from '../../database/database.types.js';
import { generationHistory } from '../../database/schema/index.js';

@Injectable()
export class GenerationHistoryRepository {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  async create(userId: string, title: string, sourceName: string, summary: string) {
    const [entry] = await this.db
      .insert(generationHistory)
      .values({ userId, title, sourceName, summary })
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
        hasSummary: isNotNull(generationHistory.summary),
        updatedAt: generationHistory.updatedAt,
      })
      .from(generationHistory)
      .where(eq(generationHistory.userId, userId))
      .orderBy(desc(generationHistory.updatedAt), desc(generationHistory.id))
      .limit(pageSize + 1)
      .offset((page - 1) * pageSize);
  }

  get(userId: string, id: string) {
    return this.db
      .select({ summary: generationHistory.summary })
      .from(generationHistory)
      .where(and(eq(generationHistory.userId, userId), eq(generationHistory.id, id)))
      .limit(1)
      .then(([entry]) => entry);
  }
}
