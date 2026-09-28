import { Injectable, signal } from '@angular/core';

// Where the backend runs
const API_URL = 'http://localhost:3000';

export interface AuthUser {
  id: string;
  email: string;
  username: string;
}

// Sends signup and login requests and remembers who is signed in.
// The user is only kept in memory for now, so refreshing the page signs out.
@Injectable({ providedIn: 'root' })
export class AuthService {
  // null means nobody is signed in
  readonly currentUser = signal<AuthUser | null>(null);

  async signup(email: string, username: string, password: string): Promise<void> {
    const user = await post('/auth/signup', { email, username, password });
    this.currentUser.set(user);
  }

  async login(identifier: string, password: string): Promise<void> {
    const user = await post('/auth/login', { identifier, password });
    this.currentUser.set(user);
  }

  logout(): void {
    this.currentUser.set(null);
  }
}

// Sends JSON to the backend and returns the user it sends back.
// If the backend says no, throws an Error with the backend's message.
async function post(path: string, body: object): Promise<AuthUser> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('Could not reach the server. Is the backend running?');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const message = data?.message;
    throw new Error(
      typeof message === 'string' ? message : 'Something went wrong. Please try again.',
    );
  }
  return data.user;
}
