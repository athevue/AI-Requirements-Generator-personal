import { TestBed } from '@angular/core/testing';
import { type Account, AdminApi } from '../../core/services/admin-api';
import { type AuthUser, AuthService } from '../../core/services/auth.service';
import { AccountManagementPage } from './account-management-page';

describe('AccountManagementPage', () => {
  const created = '2026-10-24T00:00:00Z';
  const accounts: Account[] = [
    { id: 'r', email: 'root', role: 'root', disabled: false, createdAt: created },
    { id: 'a', email: 'admin@example.com', role: 'admin', disabled: false, createdAt: created },
    { id: 'u', email: 'user@example.com', role: 'user', disabled: false, createdAt: created },
    { id: 'd', email: 'off@example.com', role: 'user', disabled: true, createdAt: created },
  ];

  // Opens the page signed in with `role`
  async function openAs(role: AuthUser['role']) {
    const api = {
      listAccounts: vi.fn().mockResolvedValue(accounts),
      changeRole: vi.fn().mockResolvedValue(undefined),
      setDisabled: vi.fn().mockResolvedValue(undefined),
    };
    TestBed.configureTestingModule({ providers: [{ provide: AdminApi, useValue: api }] });
    TestBed.inject(AuthService).currentUser.set({ id: 'me', email: 'me@example.com', role });
    const fixture = TestBed.createComponent(AccountManagementPage);
    const page = fixture.nativeElement as HTMLElement;
    // The unit-test DOM has no native dialog implementation; browser tests cover it.
    const dialogElement = page.querySelector('dialog')!;
    Object.defineProperty(dialogElement, 'showModal', { value: vi.fn() });
    Object.defineProperty(dialogElement, 'close', {
      value: vi.fn(() => dialogElement.dispatchEvent(new Event('close'))),
    });
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(page.querySelectorAll('tbody tr')).toHaveLength(accounts.length);
    });

    const row = (email: string) =>
      [...page.querySelectorAll('tbody tr')].find((r) => r.textContent!.includes(email))!;
    const editButton = (email: string) =>
      row(email).querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!;
    const edit = async (email: string) => {
      editButton(email).click();
      await fixture.whenStable();
    };
    // The dialog's content, or null when it's closed
    const dialog = () => page.querySelector<HTMLElement>('dialog form');
    const choose = async (id: 'role-select' | 'status-select', value: string) => {
      const select = dialog()!.querySelector<HTMLSelectElement>(`#${id}`)!;
      select.value = value;
      select.dispatchEvent(new Event('change'));
      await fixture.whenStable();
    };
    const dialogButton = (label: string) =>
      [...dialog()!.querySelectorAll('button')].find((b) => b.textContent!.trim() === label)!;
    return { api, fixture, row, editButton, edit, dialog, choose, dialogButton };
  }

  afterEach(() => vi.restoreAllMocks());

  it('shows each account status and only lets each role edit who it may', async () => {
    const asAdmin = await openAs('admin');
    expect(asAdmin.row('user@example.com').textContent).toContain('Active');
    expect(asAdmin.row('off@example.com').textContent).toContain('Disabled');
    expect(asAdmin.editButton('user@example.com').disabled).toBe(false);
    expect(asAdmin.editButton('off@example.com').disabled).toBe(false);
    // Only root edits admins, and root is protected: their icons are grayed out
    expect(asAdmin.editButton('admin@example.com').disabled).toBe(true);
    expect(asAdmin.editButton('admin@example.com').title).toBe('Only root can edit administrators');
    expect(asAdmin.editButton('root').disabled).toBe(true);
    expect(asAdmin.editButton('root').title).toBe('The root account is protected');

    TestBed.resetTestingModule();
    const asRoot = await openAs('root');
    expect(asRoot.editButton('admin@example.com').disabled).toBe(false);
  });

  it('opens the edit dialog with the current role and status, and only saves changes', async () => {
    const { api, edit, dialog, choose, dialogButton } = await openAs('admin');
    await edit('user@example.com');
    expect(dialog()!.textContent).toContain('user@example.com');
    expect(dialog()!.querySelector<HTMLSelectElement>('#role-select')!.value).toBe('user');
    expect(dialog()!.querySelector<HTMLSelectElement>('#status-select')!.value).toBe('active');
    expect(dialogButton('Save').disabled).toBe(true); // nothing changed yet

    await choose('role-select', 'admin');
    expect(dialog()!.textContent).toContain('Can also manage user accounts.');
    dialogButton('Save').click();
    await vi.waitFor(() => expect(api.changeRole).toHaveBeenCalledWith('u', 'admin'));
    expect(api.setDisabled).not.toHaveBeenCalled();
  });

  it('disables an account from the edit dialog', async () => {
    const { api, fixture, edit, dialog, choose, dialogButton } = await openAs('admin');
    await edit('user@example.com');
    await choose('status-select', 'disabled');
    expect(dialog()!.textContent).toContain("Can't sign in");
    dialogButton('Save').click();
    await vi.waitFor(() => expect(api.setDisabled).toHaveBeenCalledWith('u', true));
    expect(api.changeRole).not.toHaveBeenCalled();
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(dialog()).toBeNull();
    });
  });

  it('re-enables a disabled account', async () => {
    const { api, edit, choose, dialogButton } = await openAs('admin');
    await edit('off@example.com');
    await choose('status-select', 'active');
    dialogButton('Save').click();
    await vi.waitFor(() => expect(api.setDisabled).toHaveBeenCalledWith('d', false));
  });

  it('closes without saving on Cancel', async () => {
    const { api, fixture, edit, dialog, choose, dialogButton } = await openAs('admin');
    await edit('user@example.com');
    await choose('role-select', 'admin');
    dialogButton('Cancel').click();
    await fixture.whenStable();
    expect(dialog()).toBeNull();
    expect(api.changeRole).not.toHaveBeenCalled();
  });

  it('keeps the dialog open and shows the error when saving fails', async () => {
    const { api, fixture, edit, dialog, choose, dialogButton } = await openAs('admin');
    api.setDisabled.mockRejectedValue(new Error('Only root can change an administrator'));
    await edit('user@example.com');
    await choose('status-select', 'disabled');
    dialogButton('Save').click();
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(dialog()?.querySelector('[role="alert"]')?.textContent).toContain(
        'Only root can change an administrator',
      );
    });
  });

  it("doesn't let an account be an admin and disabled at the same time", async () => {
    const { edit, dialog, choose } = await openAs('admin');
    const option = (select: string, value: string) =>
      dialog()!.querySelector<HTMLOptionElement>(`#${select} option[value="${value}"]`)!;

    await edit('user@example.com');
    await choose('role-select', 'admin');
    expect(option('status-select', 'disabled').disabled).toBe(true);
    expect(dialog()!.textContent).toContain("Admins can't be disabled");

    await choose('role-select', 'user');
    await choose('status-select', 'disabled');
    expect(option('role-select', 'admin').disabled).toBe(true);
    expect(dialog()!.textContent).toContain("Disabled accounts can't be made admins");
  });
});
