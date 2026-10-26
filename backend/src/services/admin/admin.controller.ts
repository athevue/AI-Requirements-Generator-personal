import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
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

  // GET /admin/users  Every account that hasn't been deleted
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

  // DELETE /admin/users/:id  Regular accounts only
  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.admin.deleteAccount(id);
  }
}
