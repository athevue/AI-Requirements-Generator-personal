import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { type AuthedRequest, Public } from './auth.guard.js';
import { AuthService, type AuthBody, type PublicUser } from './auth.service.js';
import {
  SESSION_COOKIE,
  SESSION_COOKIE_OPTIONS,
  SessionService,
} from './session.service.js';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly sessions: SessionService,
  ) {}

  // POST /auth/signup  { email, password }
  @Public()
  @Post('signup')
  async signup(
    @Body() body: AuthBody,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.startSession(await this.authService.signup(body), res);
  }

  // POST /auth/login  { email, password }
  @Public()
  @Post('login')
  @HttpCode(200)
  async login(
    @Body() body: AuthBody,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.startSession(await this.authService.login(body), res);
  }

  // GET /auth/me  Who is signed in (used when the page reloads)
  @Get('me')
  async me(@Req() req: AuthedRequest) {
    return { user: await this.authService.me(req.userId) };
  }

  // POST /auth/logout  Public so an expired session can still log out
  @Public()
  @Post('logout')
  @HttpCode(204)
  logout(@Res({ passthrough: true }) res: Response): void {
    const { maxAge: _maxAge, ...options } = SESSION_COOKIE_OPTIONS;
    res.clearCookie(SESSION_COOKIE, options);
  }

  // Puts a signed session token in an httpOnly cookie
  private async startSession(user: PublicUser, res: Response) {
    const token = await this.sessions.create(user.id);
    res.cookie(SESSION_COOKIE, token, SESSION_COOKIE_OPTIONS);
    return { user };
  }
}
