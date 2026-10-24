import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { DashboardPage } from '../../../features/dashboard/dashboard-page';
import { ApplicationShell } from './application-shell';

describe('ApplicationShell', () => {
  afterEach(() => vi.restoreAllMocks());

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '', component: DashboardPage }])],
    });
  });

  it('opens the menu with both page destinations and closes after selection', async () => {
    const fixture = TestBed.createComponent(ApplicationShell);
    await fixture.whenStable();

    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('header')?.textContent).toContain('AI Requirements Generator');
    expect(page.querySelector<HTMLImageElement>('header img[alt="Urban Science"]')?.src).toContain(
      '/usai-logo.svg',
    );
    expect(page.querySelector('a[aria-label="Log in"]')?.getAttribute('href')).toBe('/login');

    page.querySelector<HTMLButtonElement>('button[aria-label="Open navigation"]')?.click();
    await fixture.whenStable();
    const menu = page.querySelector('#main-navigation');
    expect(menu).not.toBeNull();
    expect(
      Array.from(menu?.querySelectorAll('nav a') ?? [], (link) => link.textContent?.trim()),
    ).toEqual(['Dashboard', 'Create Requirements']);
    expect(menu?.querySelector<HTMLAnchorElement>('a[href="/create"]')?.textContent).toContain(
      'Create Requirements',
    );
    expect(menu?.querySelector<HTMLAnchorElement>('a[href="/"]')?.textContent).toContain(
      'Dashboard',
    );

    menu?.querySelector<HTMLAnchorElement>('a[href="/"]')?.click();
    await fixture.whenStable();
    expect(page.querySelector('#main-navigation')).toBeNull();
  });

  it('shows the signed-in email and returns to login after logout', async () => {
    const auth = TestBed.inject(AuthService);
    auth.currentUser.set({ id: '1', email: 'omer@example.com', role: 'user' });
    const logout = vi.spyOn(auth, 'logout').mockResolvedValue();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

    const fixture = TestBed.createComponent(ApplicationShell);
    await fixture.whenStable();

    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('header')?.textContent).toContain('omer@example.com');
    const logoutButton = Array.from(page.querySelectorAll<HTMLButtonElement>('header button')).find(
      (button) => button.textContent?.includes('Log out'),
    );
    logoutButton?.click();
    await fixture.whenStable();

    expect(logout).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith('/login');
  });
});
