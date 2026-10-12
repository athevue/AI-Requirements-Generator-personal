import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { SignupPage } from './signup-page';

describe('SignupPage', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });
  afterEach(() => vi.restoreAllMocks());

  // Puts text in a box the way typing would
  function type(page: HTMLElement, name: string, value: string): void {
    const input = page.querySelector<HTMLInputElement>(`input[formControlName="${name}"]`)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  it('does not send anything when the form is empty', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const fixture = TestBed.createComponent(SignupPage);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;

    page.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    await fixture.whenStable();

    expect(page.textContent).toContain('Enter a valid email address');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends the form to the backend and goes to the dashboard', async () => {
    const user = { id: '1', email: 'warif@example.com' };
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ user }), { status: 201 }));
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(SignupPage);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;

    type(page, 'email', 'warif@example.com');
    type(page, 'password', 'Hunter22abc!');
    type(page, 'confirmPassword', 'Hunter22abc!');
    page.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();

    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/'));
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:3000/auth/signup');
    expect(JSON.parse(options!.body as string)).toEqual({
      email: 'warif@example.com',
      password: 'Hunter22abc!',
    });
  });

  it('checks off each password rule as the user types', async () => {
    const fixture = TestBed.createComponent(SignupPage);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    const metRules = () =>
      [...page.querySelectorAll('#password-rules li.text-green-700')].map((li) =>
        li.textContent!.replace(/[✓○]|\(done\)/g, '').trim(),
      );

    expect(metRules()).toEqual([]);

    type(page, 'password', 'abcdefgh');
    await fixture.whenStable();
    expect(metRules()).toEqual(['At least 8 characters']);

    type(page, 'password', 'Abcdefg1!');
    await fixture.whenStable();
    expect(metRules()).toEqual([
      'At least 8 characters',
      'An uppercase letter',
      'A number',
      'A special character',
    ]);
  });

  it('explains a weak password instead of doing nothing on submit', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const fixture = TestBed.createComponent(SignupPage);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;

    type(page, 'email', 'warif@example.com');
    type(page, 'password', 'password123');
    type(page, 'confirmPassword', 'password123');
    page.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    await fixture.whenStable();

    expect(page.textContent).toContain('Your password is missing the rules marked below.');
    expect(page.querySelectorAll('#password-rules li.text-red-600')).toHaveLength(2);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows and hides both password boxes', async () => {
    const fixture = TestBed.createComponent(SignupPage);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    const password = page.querySelector<HTMLInputElement>('#password')!;
    const confirm = page.querySelector<HTMLInputElement>('#confirm-password')!;
    const toggles = page.querySelectorAll<HTMLButtonElement>('button[aria-pressed]');

    expect(password.type).toBe('password');
    toggles[0].click();
    await fixture.whenStable();
    expect(password.type).toBe('text');
    expect(toggles[0].getAttribute('aria-label')).toBe('Hide password');

    expect(confirm.type).toBe('password');
    toggles[1].click();
    await fixture.whenStable();
    expect(confirm.type).toBe('text');
  });

  it('says right away whether the passwords match and blocks a mismatch', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const fixture = TestBed.createComponent(SignupPage);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    const match = () => page.querySelector('#password-match')!.textContent!.trim();

    type(page, 'email', 'warif@example.com');
    type(page, 'password', 'Hunter22abc!');
    type(page, 'confirmPassword', 'Hunter22');
    await fixture.whenStable();
    expect(match()).toBe('Passwords do not match');

    page.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    await fixture.whenStable();
    expect(fetchMock).not.toHaveBeenCalled();

    type(page, 'confirmPassword', 'Hunter22abc!');
    await fixture.whenStable();
    expect(match()).toBe('✓ Passwords match');
  });

  it('shows "already registered" under the email box', async () => {
    const error = { statusCode: 409, field: 'email', message: 'This email is already registered' };
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(error), { status: 409 }),
    );
    const fixture = TestBed.createComponent(SignupPage);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;

    type(page, 'email', 'warif@example.com');
    type(page, 'password', 'Hunter22abc!');
    type(page, 'confirmPassword', 'Hunter22abc!');
    page.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();

    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(page.textContent).toContain('This email is already registered.');
    });
    expect(page.querySelector('[role="alert"]')).toBeNull();
  });
});
