import { DatePipe } from '@angular/common';
import { Component, type ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { type Account, AdminApi } from '../../core/services/admin-api';
import { AuthService } from '../../core/services/auth.service';

type EditableRole = 'user' | 'admin';
type Status = 'active' | 'disabled';

const ROLE_LABELS: Record<Account['role'], string> = {
  user: 'User',
  admin: 'Admin',
  root: 'Root',
};

// The roles an account can be given, with what each one allows
const ROLE_OPTIONS: { value: EditableRole; label: string; description: string }[] = [
  { value: 'user', label: 'User', description: 'Can generate, review and export requirements.' },
  { value: 'admin', label: 'Admin', description: 'Can also manage user accounts.' },
];

const STATUS_OPTIONS: { value: Status; label: string; description: string }[] = [
  { value: 'active', label: 'Active', description: 'Can sign in and use the app.' },
  {
    value: 'disabled',
    label: 'Disabled',
    description: "Can't sign in. Their data is kept, and the account can be enabled again.",
  },
];

// Lets admins and root edit an account's role and status (active or disabled).
// Only root can edit admins, and nobody can edit root.
// The backend enforces the same rules.
@Component({
  imports: [DatePipe],
  selector: 'app-account-management-page',
  templateUrl: './account-management-page.html',
})
export class AccountManagementPage {
  private readonly api = inject(AdminApi);
  protected readonly me = inject(AuthService).currentUser;
  protected readonly roleLabels = ROLE_LABELS;
  protected readonly roleOptions = ROLE_OPTIONS;
  protected readonly statusOptions = STATUS_OPTIONS;

  protected readonly accounts = signal<Account[]>([]);
  protected readonly loading = signal(false);
  protected readonly loadError = signal('');
  protected readonly notice = signal('');

  // The account being edited and the values picked in the dialog
  protected readonly editing = signal<Account | null>(null);
  protected readonly selectedRole = signal<EditableRole>('user');
  protected readonly selectedStatus = signal<Status>('active');
  protected readonly dialogError = signal('');
  protected readonly saving = signal(false);
  private readonly dialogElement =
    viewChild.required<ElementRef<HTMLDialogElement>>('accountDialog');

  // True when something in the dialog differs from the saved account
  protected readonly hasChanges = computed(() => {
    const account = this.editing();
    if (!account) return false;
    return (
      this.selectedRole() !== account.role ||
      (this.selectedStatus() === 'disabled') !== account.disabled
    );
  });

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

  // Regular users can be edited by admins and root; admins only by root.
  // Root is never editable.
  protected canEdit(account: Account): boolean {
    if (account.role === 'user') return true;
    return account.role === 'admin' && this.me()?.role === 'root';
  }

  // Why a row's edit icon is grayed out
  protected protectedReason(account: Account): string {
    return account.role === 'root'
      ? 'The root account is protected'
      : 'Only root can edit administrators';
  }

  protected openEditDialog(account: Account): void {
    this.selectedRole.set(account.role === 'admin' ? 'admin' : 'user');
    this.selectedStatus.set(account.disabled ? 'disabled' : 'active');
    this.dialogError.set('');
    this.notice.set('');
    this.editing.set(account);
    this.dialogElement().nativeElement.showModal();
  }

  protected closeDialog(): void {
    if (this.saving()) return;
    this.dialogElement().nativeElement.close();
  }

  // The native dialog closed (Cancel, the X, Escape, or after saving)
  protected onDialogClosed(): void {
    this.editing.set(null);
  }

  // Escape closes the dialog, except while changes are being saved
  protected onDialogCancel(event: Event): void {
    if (this.saving()) event.preventDefault();
  }

  protected selectRole(event: Event): void {
    this.selectedRole.set((event.target as HTMLSelectElement).value as EditableRole);
  }

  protected selectStatus(event: Event): void {
    this.selectedStatus.set((event.target as HTMLSelectElement).value as Status);
  }

  protected roleDescription(role: EditableRole): string {
    return ROLE_OPTIONS.find((option) => option.value === role)?.description ?? '';
  }

  protected statusDescription(status: Status): string {
    return STATUS_OPTIONS.find((option) => option.value === status)?.description ?? '';
  }

  // Saves whatever changed. On success closes the dialog and reloads the list;
  // on failure keeps the dialog open and shows the error inside it.
  protected async save(): Promise<void> {
    const account = this.editing();
    if (!account || !this.hasChanges() || this.saving()) return;
    const role = this.selectedRole();
    const disabled = this.selectedStatus() === 'disabled';

    this.saving.set(true);
    this.dialogError.set('');
    try {
      // An account can't be an admin and disabled at once, so enable before
      // a role change, and change the role before disabling
      const statusChanged = disabled !== account.disabled;
      if (statusChanged && !disabled) {
        await this.api.setDisabled(account.id, false);
      }
      if (role !== account.role) {
        await this.api.changeRole(account.id, role);
      }
      if (statusChanged && disabled) {
        await this.api.setDisabled(account.id, true);
      }
      this.saving.set(false);
      this.closeDialog();
      this.notice.set(`Saved changes to ${account.email}.`);
    } catch (err) {
      this.dialogError.set(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      this.saving.set(false);
      // Refresh either way, in case the first change saved before the second failed
      await this.load();
    }
  }
}
