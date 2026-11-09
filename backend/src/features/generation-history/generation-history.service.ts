import {
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { GenerationHistoryRepository } from './generation-history.repository.js';
import {
  type RequirementRow,
  serializeRequirementRows,
} from './requirement-rows.js';
import { findSimilar } from './similarity.js';

@Injectable()
export class GenerationHistoryService {
  private readonly logger = new Logger(GenerationHistoryService.name);
  constructor(private readonly repository: GenerationHistoryRepository) {}

  async createEdited(
    userId: string,
    rows: RequirementRow[],
    sourceName: string,
  ) {
    const title =
      rows
        .find((row) => row.type !== 'text')
        ?.title.trim()
        .slice(0, 160) || 'Edited requirements';
    try {
      const entry = await this.repository.createEdited(
        userId,
        title,
        sourceName,
        serializeRequirementRows(rows),
      );
      if (!entry) throw new Error('Generation unavailable');
      return entry;
    } catch {
      throw new ServiceUnavailableException(
        'Unable to save requirements. Please try again.',
      );
    }
  }

  async updateEdited(userId: string, id: string, rows: RequirementRow[]) {
    let entry;
    try {
      entry = await this.repository.updateEdited(
        userId,
        id,
        serializeRequirementRows(rows),
      );
    } catch {
      throw new ServiceUnavailableException(
        'Unable to save requirements. Please try again.',
      );
    }
    if (!entry) throw new NotFoundException('Generation not found');
    return entry;
  }

  async requireOwned(userId: string, id: string) {
    let entry;
    try {
      entry = await this.repository.findOwned(userId, id);
    } catch {
      throw new ServiceUnavailableException(
        'Unable to load generation history. Please try again.',
      );
    }
    if (!entry) throw new NotFoundException('Generation not found');
  }

  // Compares a new generation with the user's saved ones. A failed check is
  // reported as unchecked so the caller can still save.
  async checkSimilarity(userId: string, summary: string) {
    try {
      const saved = await this.repository.listForSimilarity(userId, 500);
      return { checked: true, matches: findSimilar(summary, saved) };
    } catch {
      this.logger.error('Could not check for similar generations');
      return { checked: false, matches: [] };
    }
  }

  async record(
    userId: string,
    title: string,
    sourceName: string,
    summary: string,
    generationId?: string,
  ) {
    try {
      const entry = generationId
        ? await this.repository.update(
            userId,
            generationId,
            title,
            sourceName.slice(0, 255),
            summary,
          )
        : await this.repository.create(
            userId,
            title,
            sourceName.slice(0, 255),
            summary,
          );
      if (!entry) throw new Error('Generation unavailable');
      return { saved: true as const, entry };
    } catch {
      this.logger.error('Could not save Dashboard history');
      return {
        saved: false as const,
        saveError:
          'Requirements were generated, but the Dashboard entry could not be saved. Export your requirements before leaving this page.',
      };
    }
  }

  async detail(userId: string, id: string) {
    let entry;
    try {
      entry = await this.repository.detail(userId, id);
    } catch {
      throw new ServiceUnavailableException(
        'Unable to load this generation. Please try again.',
      );
    }
    if (!entry) throw new NotFoundException('Generation not found');
    return entry;
  }

  async rename(userId: string, id: string, title: string) {
    let entry;
    try {
      entry = await this.repository.rename(userId, id, title);
    } catch {
      throw new ServiceUnavailableException(
        'Unable to save the title. Please try again.',
      );
    }
    if (!entry) throw new NotFoundException('Generation not found');
    return entry;
  }

  async list(userId: string, page: number, search = '') {
    const pageSize = 25;
    try {
      const entries = await this.repository.list(
        userId,
        page,
        pageSize,
        search,
      );
      return {
        items: entries.slice(0, pageSize),
        page,
        hasMore: entries.length > pageSize,
      };
    } catch {
      throw new ServiceUnavailableException(
        'Unable to load generation history. Please try again.',
      );
    }
  }
}
