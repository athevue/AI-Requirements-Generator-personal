import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import {
  AuthService,
  type LoginBody,
  type SignupBody,
} from './auth.service.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  // POST /auth/signup  { email, username, password }
  @Post('signup')
  async signup(@Body() body: SignupBody) {
    return { user: await this.authService.signup(body) };
  }

  // POST /auth/login  { identifier, password }
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: LoginBody) {
    return { user: await this.authService.login(body) };
  }
}
