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

  async record(userId: string, title: string, sourceName: string, summary: string) {
    try {
      const entry = await this.repository.create(
        userId,
        title,
        sourceName.slice(0, 255),
        summary,
      );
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

  async get(userId: string, id: string) {
    try {
      const entry = await this.repository.get(userId, id);
      if (!entry) throw new NotFoundException('Generation not found');
      return { summary: entry.summary };
    } catch (error: unknown) {
      if (error instanceof NotFoundException) throw error;
      throw new ServiceUnavailableException('Unable to load this generation. Please try again.');
    }
  }
}
