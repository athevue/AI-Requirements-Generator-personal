import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { LoginPage } from './login-page';

describe('LoginPage', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });
  afterEach(() => vi.restoreAllMocks());

  // Opens the page, types an email and password, and presses Log in
  async function submitLogin(password: string) {
    const fixture = TestBed.createComponent(LoginPage);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    for (const [name, value] of [
      ['email', 'warif@example.com'],
      ['password', password],
    ]) {
      const input = page.querySelector<HTMLInputElement>(`input[formControlName="${name}"]`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
    page.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    return { fixture, page };
  }

  it('logs in and goes to the dashboard', async () => {
    const user = { id: '1', email: 'warif@example.com' };
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ user }), { status: 200 }));
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

    await submitLogin('hunter22abc');

    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/'));
    expect(fetchMock.mock.calls[0][0]).toBe('http://localhost:3000/auth/login');
  });

  it('shows the error from the backend when the password is wrong', async () => {
    const error = { message: 'Invalid email or password' };
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(error), { status: 401 }),
    );

    const { fixture, page } = await submitLogin('wrong-pass');

    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(page.querySelector('[role="alert"]')?.textContent).toContain(
        'Invalid email or password',
      );
    });
  });

  it('shows and hides the password', async () => {
    const fixture = TestBed.createComponent(LoginPage);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    const password = page.querySelector<HTMLInputElement>('#password')!;
    const toggle = page.querySelector<HTMLButtonElement>('button[aria-pressed]')!;

    expect(password.type).toBe('password');
    toggle.click();
    await fixture.whenStable();
    expect(password.type).toBe('text');
    toggle.click();
    await fixture.whenStable();
    expect(password.type).toBe('password');
  });
});
