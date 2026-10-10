import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { DashboardPage } from '../../../features/dashboard/dashboard-page';
import { ApplicationShell } from './application-shell';

describe('ApplicationShell', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: 'dashboard', component: DashboardPage }])],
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
    expect(menu?.querySelector<HTMLAnchorElement>('a[href="/"]')?.textContent).toContain(
      'Create Requirements',
    );
    expect(menu?.querySelector<HTMLAnchorElement>('a[href="/dashboard"]')?.textContent).toContain(
      'Dashboard',
    );

    menu?.querySelector<HTMLAnchorElement>('a[href="/dashboard"]')?.click();
    await fixture.whenStable();
    expect(page.querySelector('#main-navigation')).toBeNull();
  });
});
