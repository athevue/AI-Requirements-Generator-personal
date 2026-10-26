import {
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { GenerationHistoryRepository } from './generation-history.repository.js';

@Injectable()
export class GenerationHistoryService {
  private readonly logger = new Logger(GenerationHistoryService.name);
  constructor(private readonly repository: GenerationHistoryRepository) {}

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

  async list(userId: string, page: number) {
    const pageSize = 25;
    try {
      const entries = await this.repository.list(userId, page, pageSize);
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
