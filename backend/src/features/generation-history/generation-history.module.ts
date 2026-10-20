import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module.js';
import { GenerationHistoryController } from './generation-history.controller.js';
import { GenerationHistoryService } from './generation-history.service.js';
import { GenerationHistoryRepository } from './generation-history.repository.js';

@Module({
  imports: [DatabaseModule],
  controllers: [GenerationHistoryController],
  providers: [GenerationHistoryService, GenerationHistoryRepository],
  exports: [GenerationHistoryService],
})
export class GenerationHistoryModule {}
