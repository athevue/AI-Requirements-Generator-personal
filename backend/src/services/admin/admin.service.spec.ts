import type { UsersRepository } from '../auth/users.repository.js';
import { AdminService } from './admin.service.js';

describe('AdminService', () => {
  // A fake repository so the tests don't need a real database
  const repo = {
    findById: vi.fn(),
    listAll: vi.fn(),
    updateRole: vi.fn(),
    setDisabledAt: vi.fn(),
  };
  const service = new AdminService(repo as unknown as UsersRepository);

  const admin = { id: 'admin-1', role: 'admin' as const };
  const root = { id: 'root-1', role: 'root' as const };
  const account = (role: string, disabledAt: Date | null = null) => ({
    id: 'target-1',
    email: 'someone@example.com',
    role,
    disabledAt,
    createdAt: new Date(),
  });

  beforeEach(() => {
    vi.resetAllMocks();
    repo.updateRole.mockImplementation((id: string, role: string) => ({
      ...account(role),
      id,
    }));
    repo.setDisabledAt.mockImplementation(
      (id: string, disabledAt: Date | null) => ({
        ...account('user', disabledAt),
        id,
      }),
    );
  });

  it('lists every account with whether it is disabled', async () => {
    repo.listAll.mockResolvedValue([
      account('user'),
      account('user', new Date()),
    ]);
    const accounts = await service.listAccounts();
    expect(accounts.map((a) => a.disabled)).toEqual([false, true]);
  });

  it('lets an admin or root change a regular user to admin', async () => {
    for (const actor of [admin, root]) {
      repo.findById.mockResolvedValue(account('user'));
      await expect(
        service.changeRole(actor, 'target-1', 'admin'),
      ).resolves.toMatchObject({ role: 'admin' });
    }
  });

  it('only lets root change an admin back to user', async () => {
    repo.findById.mockResolvedValue(account('admin'));
    await expect(service.changeRole(admin, 'target-1', 'user')).rejects.toThrow(
      'Only root can change an administrator',
    );
    await expect(
      service.changeRole(root, 'target-1', 'user'),
    ).resolves.toMatchObject({ role: 'user' });
  });

  it('disables and re-enables a regular user', async () => {
    repo.findById.mockResolvedValue(account('user'));
    await expect(
      service.setDisabled(admin, 'target-1', true),
    ).resolves.toMatchObject({ disabled: true });
    expect(repo.setDisabledAt).toHaveBeenCalledWith(
      'target-1',
      expect.any(Date),
    );

    repo.findById.mockResolvedValue(account('user', new Date()));
    await expect(
      service.setDisabled(admin, 'target-1', false),
    ).resolves.toMatchObject({ disabled: false });
    expect(repo.setDisabledAt).toHaveBeenLastCalledWith('target-1', null);
  });

  it('never lets an account be an admin and disabled at the same time', async () => {
    repo.findById.mockResolvedValue(account('admin'));
    await expect(service.setDisabled(root, 'target-1', true)).rejects.toThrow(
      "Admins can't be disabled",
    );
    repo.findById.mockResolvedValue(account('user', new Date()));
    await expect(service.changeRole(root, 'target-1', 'admin')).rejects.toThrow(
      'Enable the account before making it an admin',
    );
    expect(repo.setDisabledAt).not.toHaveBeenCalled();
    expect(repo.updateRole).not.toHaveBeenCalled();
  });

  it('only lets root change an admin', async () => {
    repo.findById.mockResolvedValue(account('admin'));
    await expect(service.setDisabled(admin, 'target-1', false)).rejects.toThrow(
      'Only root can change an administrator',
    );
  });

  it('never changes or disables the root account', async () => {
    repo.findById.mockResolvedValue(account('root'));
    await expect(service.changeRole(root, 'target-1', 'user')).rejects.toThrow(
      'The root account cannot be changed',
    );
    await expect(service.setDisabled(root, 'target-1', true)).rejects.toThrow(
      'The root account cannot be changed',
    );
    expect(repo.updateRole).not.toHaveBeenCalled();
    expect(repo.setDisabledAt).not.toHaveBeenCalled();
  });

  it('rejects missing accounts and bad input', async () => {
    repo.findById.mockResolvedValue(undefined);
    await expect(service.setDisabled(root, 'target-1', true)).rejects.toThrow(
      'Account not found',
    );
    await expect(service.changeRole(root, 'target-1', 'root')).rejects.toThrow(
      'Role must be admin or user',
    );
    await expect(service.setDisabled(root, 'target-1', 'yes')).rejects.toThrow(
      'disabled must be true or false',
    );
  });
});
