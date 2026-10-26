import { Injectable, signal } from '@angular/core';

// Where the backend runs
export const API_URL = 'http://localhost:3000';

export interface AuthUser {
  id: string;
  email: string;
  role: 'user' | 'admin' | 'root';
}

// An error from the backend. `field` names the form box it belongs to
// (for example 'email' when that email is already registered).
export class AuthError extends Error {
  constructor(
    message: string,
    readonly field?: string,
  ) {
    super(message);
  }
}

// Sends signup and login requests and remembers who is signed in.
// The backend keeps the session in an httpOnly cookie, so a page refresh
// asks the backend who is signed in (see restoreSession).
@Injectable({ providedIn: 'root' })
export class AuthService {
  // null means nobody is signed in
  readonly currentUser = signal<AuthUser | null>(null);

  private restoring?: Promise<AuthUser | null>;

  // Asks the backend once per page load who is signed in.
  // Route guards wait for this before deciding where to send the user.
  restoreSession(): Promise<AuthUser | null> {
    this.restoring ??= fetch(`${API_URL}/auth/me`, { credentials: 'include' })
      .then(async (response) => (response.ok ? (await response.json()).user : null))
      .catch(() => null)
      .then((user: AuthUser | null) => this.setUser(user));
    return this.restoring;
  }

  async signup(email: string, password: string): Promise<void> {
    this.setUser(await post('/auth/signup', { email, password }));
  }

  async login(email: string, password: string): Promise<void> {
    this.setUser(await post('/auth/login', { email, password }));
  }

  async logout(): Promise<void> {
    await fetch(`${API_URL}/auth/logout`, { method: 'POST', credentials: 'include' }).catch(
      () => undefined,
    );
    this.setUser(null);
  }

  // Also updates the saved answer so route guards see the change right away
  private setUser(user: AuthUser | null): AuthUser | null {
    this.currentUser.set(user);
    this.restoring = Promise.resolve(user);
    return user;
  }
}

// Sends JSON to the backend and returns the user it sends back.
// If the backend says no, throws an AuthError with the backend's message.
async function post(path: string, body: object): Promise<AuthUser> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'include', // lets the backend set the session cookie
    });
  } catch {
    throw new AuthError('Could not reach the server. Is the backend running?');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const message = data?.message;
    const field = data?.field;
    throw new AuthError(
      typeof message === 'string' ? message : 'Something went wrong. Please try again.',
      typeof field === 'string' ? field : undefined,
    );
  }
  return data.user;
}
