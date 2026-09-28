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

    expect(page.textContent).toContain('Enter a valid email address.');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends the form to the backend and goes to the dashboard', async () => {
    const user = { id: '1', email: 'warif@example.com', username: 'warif_h' };
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ user }), { status: 201 }));
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(SignupPage);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;

    type(page, 'email', 'warif@example.com');
    type(page, 'username', 'warif_h');
    type(page, 'password', 'hunter22abc');
    page.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();

    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/'));
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:3000/auth/signup');
    expect(JSON.parse(options!.body as string)).toEqual({
      email: 'warif@example.com',
      username: 'warif_h',
      password: 'hunter22abc',
    });
  });
});
