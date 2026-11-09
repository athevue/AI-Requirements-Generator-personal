import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Req,
} from '@nestjs/common';
import { type AuthedRequest, Roles } from '../auth/auth.guard.js';
import { AdminService } from './admin.service.js';

// Account management. Only admins and root get past the guard.
@Controller('admin/users')
@Roles('admin', 'root')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  // GET /admin/users  Every account, with its role and whether it's disabled
  @Get()
  async list() {
    return { users: await this.admin.listAccounts() };
  }

  // PATCH /admin/users/:id/role  { role: 'admin' | 'user' }
  @Patch(':id/role')
  async changeRole(
    @Req() req: AuthedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body('role') role: unknown,
  ) {
    const actor = { id: req.userId, role: req.userRole };
    return { user: await this.admin.changeRole(actor, id, role) };
  }

  // PATCH /admin/users/:id/status  { disabled: true | false }
  @Patch(':id/status')
  async setStatus(
    @Req() req: AuthedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body('disabled') disabled: unknown,
  ) {
    const actor = { id: req.userId, role: req.userRole };
    return { user: await this.admin.setDisabled(actor, id, disabled) };
  }
}
