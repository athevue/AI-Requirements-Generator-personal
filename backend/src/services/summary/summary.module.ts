import { Module } from '@nestjs/common';
import { SummaryController } from './summary.controller.js';
import { SummaryService } from './summary.service.js';
import { GenerationHistoryModule } from '../../features/generation-history/generation-history.module.js';

@Module({
  imports: [GenerationHistoryModule],
  controllers: [SummaryController],
  providers: [SummaryService],
})
export class SummaryModule {}
