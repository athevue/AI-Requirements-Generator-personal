import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { AuthedRequest } from '../../services/auth/auth.guard.js';
import { GenerationHistoryService } from './generation-history.service.js';
import { parseEditedRequirements } from './requirement-rows.js';

function requireUuid(id: string): void {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  ) {
    throw new BadRequestException('id must be a UUID');
  }
}

@Controller('generation-history')
export class GenerationHistoryController {
  constructor(private readonly history: GenerationHistoryService) {}

  @Post()
  create(@Req() request: AuthedRequest, @Body() body: unknown) {
    const { rows, sourceName } = parseEditedRequirements(body);
    return this.history.createEdited(request.userId, rows, sourceName);
  }

  @Patch(':id')
  update(
    @Req() request: AuthedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    requireUuid(id);
    const { rows } = parseEditedRequirements(body);
    return this.history.updateEdited(request.userId, id, rows);
  }

  @Get(':id')
  detail(@Req() request: AuthedRequest, @Param('id') id: string) {
    requireUuid(id);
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
