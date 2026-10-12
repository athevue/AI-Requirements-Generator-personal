import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service.js';
import { Public } from './services/auth/auth.guard.js';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  // Public so you can check the server is up without logging in
  @Public()
  @Get()
  getHello(): string {
    return this.appService.getHello();
  }
}
