import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { AuthGuard } from './auth.guard.js';
import { SessionService } from './session.service.js';

describe('AuthGuard', () => {
  const sessions = new SessionService(
    new JwtService({ secret: 'test-secret' }),
  );
  const reflector = new Reflector();
  const guard = new AuthGuard(reflector, sessions);

  // A fake request with the given cookies, to a public or protected route
  function contextFor(cookies: Record<string, string>, isPublic = false) {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(isPublic);
    const request: Record<string, unknown> = { cookies };
    const context = {
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
    return { context, request };
  }

  it('lets a valid session through and records the user', async () => {
    const { context, request } = contextFor({
      session: await sessions.create('user-1'),
    });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.userId).toBe('user-1');
  });

  it('rejects a missing or forged session', async () => {
    const forged = await new SessionService(
      new JwtService({ secret: 'wrong-secret' }),
    ).create('user-1');

    await expect(guard.canActivate(contextFor({}).context)).rejects.toThrow(
      'Please log in',
    );
    await expect(
      guard.canActivate(contextFor({ session: forged }).context),
    ).rejects.toThrow('Please log in');
  });

  it('allows public routes without a session', async () => {
    await expect(guard.canActivate(contextFor({}, true).context)).resolves.toBe(
      true,
    );
  });
});
