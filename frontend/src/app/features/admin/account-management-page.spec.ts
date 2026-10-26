import { TestBed } from '@angular/core/testing';
import { type Account, AdminApi } from '../../core/services/admin-api';
import { type AuthUser, AuthService } from '../../core/services/auth.service';
import { AccountManagementPage } from './account-management-page';

describe('AccountManagementPage', () => {
  const accounts: Account[] = [
    { id: 'r', email: 'root', role: 'root', createdAt: '2026-10-24T00:00:00Z' },
    { id: 'a', email: 'admin@example.com', role: 'admin', createdAt: '2026-10-24T00:00:00Z' },
    { id: 'u', email: 'user@example.com', role: 'user', createdAt: '2026-10-24T00:00:00Z' },
  ];

  // Opens the page signed in with `role`, and returns each row's buttons
  async function openAs(role: AuthUser['role']) {
    const api = {
      listAccounts: vi.fn().mockResolvedValue(accounts),
      changeRole: vi.fn().mockResolvedValue(undefined),
      deleteAccount: vi.fn().mockResolvedValue(undefined),
    };
    TestBed.configureTestingModule({ providers: [{ provide: AdminApi, useValue: api }] });
    TestBed.inject(AuthService).currentUser.set({ id: 'me', email: 'me@example.com', role });
    const fixture = TestBed.createComponent(AccountManagementPage);
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect((fixture.nativeElement as HTMLElement).querySelectorAll('tbody tr')).toHaveLength(3);
    });
    const page = fixture.nativeElement as HTMLElement;
    const buttons = (email: string) =>
      [...page.querySelectorAll('tbody tr')]
        .find((row) => row.textContent!.includes(email))!
        .querySelectorAll('button');
    return { api, buttons, fixture };
  }

  afterEach(() => vi.restoreAllMocks());

  it('only shows the actions each role is allowed to take', async () => {
    const asAdmin = await openAs('admin');
    const labels = (email: string) => [...asAdmin.buttons(email)].map((b) => b.textContent!.trim());
    expect(labels('user@example.com')).toEqual(['Make admin', 'Delete']);
    expect(labels('admin@example.com')).toEqual([]); // only root can remove admin
    expect(labels('root')).toEqual([]);

    TestBed.resetTestingModule();
    const asRoot = await openAs('root');
    expect([...asRoot.buttons('admin@example.com')].map((b) => b.textContent!.trim())).toEqual([
      'Remove admin',
    ]);
  });

  it('asks for confirmation before deleting', async () => {
    const { api, buttons } = await openAs('admin');
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const deleteButton = [...buttons('user@example.com')].find(
      (b) => b.textContent!.trim() === 'Delete',
    )!;

    deleteButton.click();
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('user@example.com'));
    expect(api.deleteAccount).not.toHaveBeenCalled();

    confirm.mockReturnValue(true);
    deleteButton.click();
    await vi.waitFor(() => expect(api.deleteAccount).toHaveBeenCalledWith('u'));
  });
});
