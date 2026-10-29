import { Injectable } from '@angular/core';
import { API_URL, type AuthUser } from './auth.service';

export interface Account {
  id: string;
  email: string;
  role: AuthUser['role'];
  disabled: boolean;
  createdAt: string;
}

// Calls the backend's /admin/users endpoints (admins and root only)
@Injectable({ providedIn: 'root' })
export class AdminApi {
  async listAccounts(): Promise<Account[]> {
    return (await request('GET', '/admin/users')).users;
  }

  async changeRole(id: string, role: 'admin' | 'user'): Promise<void> {
    await request('PATCH', `/admin/users/${id}/role`, { role });
  }

  // Disabled accounts keep their data but can't sign in until enabled again
  async setDisabled(id: string, disabled: boolean): Promise<void> {
    await request('PATCH', `/admin/users/${id}/status`, { disabled });
  }
}

// Sends the request with the session cookie. If the backend says no,
// throws an Error with the backend's message.
async function request(method: string, path: string, body?: object) {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'include',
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
  return data;
}
