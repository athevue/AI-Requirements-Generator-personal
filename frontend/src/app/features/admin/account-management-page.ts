import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { type Account, AdminApi } from '../../core/services/admin-api';
import { AuthService } from '../../core/services/auth.service';

const ROLE_LABELS: Record<Account['role'], string> = {
  user: 'User',
  admin: 'Admin',
  root: 'Root',
};

// Lets admins and root promote users, remove admin privileges (root only),
// and delete regular users. The backend enforces the same rules.
@Component({
  imports: [DatePipe],
  selector: 'app-account-management-page',
  templateUrl: './account-management-page.html',
})
export class AccountManagementPage {
  private readonly api = inject(AdminApi);
  protected readonly me = inject(AuthService).currentUser;
  protected readonly roleLabels = ROLE_LABELS;

  protected readonly accounts = signal<Account[]>([]);
  protected readonly loading = signal(false);
  protected readonly loadError = signal('');
  protected readonly actionError = signal('');
  protected readonly notice = signal('');
  protected readonly busyId = signal(''); // the account an action is running on

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set('');
    try {
      this.accounts.set(await this.api.listAccounts());
    } catch (err) {
      this.loadError.set(err instanceof Error ? err.message : 'Could not load accounts.');
    } finally {
      this.loading.set(false);
    }
  }

  // Which buttons a row shows. Root and the signed-in account get none.
  protected canPromote(account: Account): boolean {
    return account.role === 'user';
  }
  protected canRemoveAdmin(account: Account): boolean {
    return account.role === 'admin' && this.me()?.role === 'root';
  }
  protected canDelete(account: Account): boolean {
    return account.role === 'user';
  }

  protected promote(account: Account): Promise<void> {
    return this.run(
      account,
      `Make ${account.email} an administrator?`,
      () => this.api.changeRole(account.id, 'admin'),
      `${account.email} is now an administrator.`,
    );
  }

  protected removeAdmin(account: Account): Promise<void> {
    return this.run(
      account,
      `Remove administrator privileges from ${account.email}?`,
      () => this.api.changeRole(account.id, 'user'),
      `${account.email} is now a regular user.`,
    );
  }

  protected remove(account: Account): Promise<void> {
    return this.run(
      account,
      `Delete ${account.email}? They will no longer be able to sign in.`,
      () => this.api.deleteAccount(account.id),
      `${account.email} was deleted.`,
    );
  }

  // Asks for confirmation, runs the action, then reloads the list
  private async run(
    account: Account,
    question: string,
    action: () => Promise<void>,
    success: string,
  ): Promise<void> {
    if (!window.confirm(question)) return;
    this.busyId.set(account.id);
    this.actionError.set('');
    this.notice.set('');
    try {
      await action();
      this.notice.set(success);
      await this.load();
    } catch (err) {
      this.actionError.set(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      this.busyId.set('');
    }
  }
}
