import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, desc, eq, isNotNull, sql } from 'drizzle-orm';
import type { Database } from '../../database/database.types.js';
import { generationHistory } from '../../database/schema/index.js';

@Injectable()
export class GenerationHistoryRepository {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  async create(
    userId: string,
    title: string,
    sourceName: string,
    summary: string,
  ) {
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

  async findOwned(userId: string, id: string) {
    const [entry] = await this.db
      .select({ id: generationHistory.id })
      .from(generationHistory)
      .where(
        and(eq(generationHistory.id, id), eq(generationHistory.userId, userId)),
      )
      .limit(1);
    return entry;
  }

  async createEdited(
    userId: string,
    title: string,
    sourceName: string,
    summary: string,
  ) {
    const [entry] = await this.db
      .insert(generationHistory)
      .values({ userId, title, sourceName, summary })
      .returning({
        id: generationHistory.id,
        title: generationHistory.title,
        sourceName: generationHistory.sourceName,
        updatedAt: generationHistory.updatedAt,
        summary: generationHistory.summary,
      });
    return entry;
  }

  async updateEdited(userId: string, id: string, summary: string) {
    const [entry] = await this.db
      .update(generationHistory)
      .set({ summary, updatedAt: sql`clock_timestamp()` })
      .where(
        and(eq(generationHistory.id, id), eq(generationHistory.userId, userId)),
      )
      .returning({
        id: generationHistory.id,
        title: generationHistory.title,
        sourceName: generationHistory.sourceName,
        updatedAt: generationHistory.updatedAt,
        summary: generationHistory.summary,
      });
    return entry;
  }

  async detail(userId: string, id: string) {
    const [entry] = await this.db
      .select({
        id: generationHistory.id,
        title: generationHistory.title,
        sourceName: generationHistory.sourceName,
        updatedAt: generationHistory.updatedAt,
        summary: generationHistory.summary,
      })
      .from(generationHistory)
      .where(
        and(eq(generationHistory.id, id), eq(generationHistory.userId, userId)),
      )
      .limit(1);
    return entry;
  }

  async update(
    userId: string,
    id: string,
    title: string,
    sourceName: string,
    summary: string,
  ) {
    const [entry] = await this.db
      .update(generationHistory)
      .set({
        title: sql`case when ${generationHistory.titleCustomized} then ${generationHistory.title} else ${title} end`,
        sourceName,
        summary,
        updatedAt: sql`clock_timestamp()`,
      })
      .where(
        and(eq(generationHistory.id, id), eq(generationHistory.userId, userId)),
      )
      .returning({
        id: generationHistory.id,
        title: generationHistory.title,
        sourceName: generationHistory.sourceName,
        updatedAt: generationHistory.updatedAt,
      });
    return entry;
  }

  // The user's most recent saved requirements, for the similarity check
  listForSimilarity(userId: string, limit: number) {
    return this.db
      .select({
        id: generationHistory.id,
        title: generationHistory.title,
        updatedAt: generationHistory.updatedAt,
        summary: generationHistory.summary,
      })
      .from(generationHistory)
      .where(
        and(
          eq(generationHistory.userId, userId),
          isNotNull(generationHistory.summary),
        ),
      )
      .orderBy(desc(generationHistory.updatedAt))
      .limit(limit);
  }

  async rename(userId: string, id: string, title: string) {
    const [entry] = await this.db
      .update(generationHistory)
      .set({ title, titleCustomized: true, updatedAt: sql`clock_timestamp()` })
      .where(
        and(eq(generationHistory.id, id), eq(generationHistory.userId, userId)),
      )
      .returning({
        id: generationHistory.id,
        title: generationHistory.title,
        updatedAt: generationHistory.updatedAt,
      });
    return entry;
  }

  list(userId: string, page: number, pageSize: number, search: string) {
    return this.db
      .select({
        id: generationHistory.id,
        title: generationHistory.title,
        sourceName: generationHistory.sourceName,
        hasSummary: isNotNull(generationHistory.summary),
        updatedAt: generationHistory.updatedAt,
      })
      .from(generationHistory)
      .where(
        and(
          eq(generationHistory.userId, userId),
          search
            ? sql`strpos(lower(${generationHistory.title}), lower(${search})) > 0`
            : undefined,
        ),
      )
      .orderBy(desc(generationHistory.updatedAt), desc(generationHistory.id))
      .limit(pageSize + 1)
      .offset((page - 1) * pageSize);
  }
}
