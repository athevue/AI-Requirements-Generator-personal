import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { AuthGuard } from './auth.guard.js';
import { SessionService } from './session.service.js';
import type { UsersRepository } from './users.repository.js';

describe('AuthGuard', () => {
  const sessions = new SessionService(
    new JwtService({ secret: 'test-secret' }),
  );
  const reflector = new Reflector();
  // A fake account lookup so the tests don't need a real database
  const users = { findById: vi.fn() };
  const guard = new AuthGuard(
    reflector,
    sessions,
    users as unknown as UsersRepository,
  );

  // A fake request with the given cookies. `labels` are what the route is
  // marked with: first @Public(), then @Roles().
  function contextFor(
    cookies: Record<string, string>,
    labels: { isPublic?: boolean; roles?: string[] } = {},
  ) {
    vi.spyOn(reflector, 'getAllAndOverride')
      .mockReturnValueOnce(labels.isPublic ?? false)
      .mockReturnValueOnce(labels.roles);
    const request: Record<string, unknown> = { cookies };
    const context = {
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
    return { context, request };
  }

  const account = (role: string, disabledAt: Date | null = null) => ({
    id: 'user-1',
    role,
    disabledAt,
  });

  beforeEach(() => vi.restoreAllMocks());

  it('lets a valid session through and records the user and role', async () => {
    users.findById.mockResolvedValue(account('user'));
    const { context, request } = contextFor({
      session: await sessions.create('user-1'),
    });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.userId).toBe('user-1');
    expect(request.userRole).toBe('user');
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

  it('rejects a disabled account even with a valid session', async () => {
    users.findById.mockResolvedValue(account('user', new Date()));
    const { context } = contextFor({
      session: await sessions.create('user-1'),
    });
    await expect(guard.canActivate(context)).rejects.toThrow('Please log in');
  });

  it('blocks a role that the route does not allow', async () => {
    users.findById.mockResolvedValue(account('user'));
    const session = await sessions.create('user-1');
    await expect(
      guard.canActivate(
        contextFor({ session }, { roles: ['admin', 'root'] }).context,
      ),
    ).rejects.toThrow('You do not have permission');

    users.findById.mockResolvedValue(account('admin'));
    await expect(
      guard.canActivate(
        contextFor({ session }, { roles: ['admin', 'root'] }).context,
      ),
    ).resolves.toBe(true);
  });

  it('allows public routes without a session', async () => {
    await expect(
      guard.canActivate(contextFor({}, { isPublic: true }).context),
    ).resolves.toBe(true);
  });
});
