import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Query,
  Req,
} from '@nestjs/common';
import type { AuthedRequest } from '../../services/auth/auth.guard.js';
import { GenerationHistoryService } from './generation-history.service.js';

@Controller('generation-history')
export class GenerationHistoryController {
  constructor(private readonly history: GenerationHistoryService) {}

  @Get(':id')
  detail(@Req() request: AuthedRequest, @Param('id') id: string) {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        id,
      )
    ) {
      throw new BadRequestException('id must be a UUID');
    }
    return this.history.detail(request.userId, id);
  }

  @Get()
  list(@Req() request: AuthedRequest, @Query('page') page = '1') {
    if (
      typeof page !== 'string' ||
      !/^[1-9]\d*$/.test(page) ||
      Number(page) > 10000
    ) {
      throw new BadRequestException('page must be between 1 and 10000');
    }
    return this.history.list(request.userId, Number(page));
  }
}
