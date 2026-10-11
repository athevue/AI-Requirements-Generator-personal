import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { AuthService, type AuthBody } from './auth.service.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  // POST /auth/signup  { email, password }
  @Post('signup')
  async signup(@Body() body: AuthBody) {
    return { user: await this.authService.signup(body) };
  }

  // POST /auth/login  { email, password }
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: AuthBody) {
    return { user: await this.authService.login(body) };
  }
}
