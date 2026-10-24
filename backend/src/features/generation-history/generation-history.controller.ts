import {
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  Req,
} from '@nestjs/common';
import type { AuthedRequest } from '../../services/auth/auth.guard.js';
import { GenerationHistoryService } from './generation-history.service.js';

@Controller('generation-history')
export class GenerationHistoryController {
  constructor(private readonly history: GenerationHistoryService) {}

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

  @Get(':id')
  get(@Req() request: AuthedRequest, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.history.get(request.userId, id);
  }
}
