import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, UrlTree } from '@angular/router';
import { type AuthUser, AuthService } from '../services/auth.service';
import { adminGuard, authGuard } from './auth.guard';

describe('authGuard', () => {
  // Runs the guard as if the user opened `url`, with the backend saying who is signed in
  async function openPage(url: string, user: AuthUser | null) {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    vi.spyOn(TestBed.inject(AuthService), 'restoreSession').mockResolvedValue(user);
    return TestBed.runInInjectionContext(() => authGuard({} as never, { url } as never)) as Promise<
      boolean | UrlTree
    >;
  }

  afterEach(() => vi.restoreAllMocks());

  it('sends signed-out users to the login page and remembers where they were going', async () => {
    const result = await openPage('/', null);
    expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe('/login?returnUrl=%2F');
  });

  it('lets signed-in users in', async () => {
    expect(await openPage('/', { id: '1', email: 'warif@example.com', role: 'user' })).toBe(true);
  });
});

describe('adminGuard', () => {
  async function openAccounts(role: AuthUser['role']) {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    vi.spyOn(TestBed.inject(AuthService), 'restoreSession').mockResolvedValue({
      id: '1',
      email: 'warif@example.com',
      role,
    });
    return TestBed.runInInjectionContext(() => adminGuard({} as never, {} as never)) as Promise<
      boolean | UrlTree
    >;
  }

  afterEach(() => vi.restoreAllMocks());

  it('lets admins and root in, and sends regular users to the dashboard', async () => {
    expect(await openAccounts('admin')).toBe(true);
    TestBed.resetTestingModule();
    expect(await openAccounts('root')).toBe(true);
    TestBed.resetTestingModule();
    const result = await openAccounts('user');
    expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe('/');
  });
});
