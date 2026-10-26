import type { UsersRepository } from '../auth/users.repository.js';
import { AdminService } from './admin.service.js';

describe('AdminService', () => {
  // A fake repository so the tests don't need a real database
  const repo = {
    findById: vi.fn(),
    updateRole: vi.fn(),
    softDelete: vi.fn(),
  };
  const service = new AdminService(repo as unknown as UsersRepository);

  const admin = { id: 'admin-1', role: 'admin' as const };
  const root = { id: 'root-1', role: 'root' as const };
  const account = (role: string, deletedAt: Date | null = null) => ({
    id: 'target-1',
    email: 'someone@example.com',
    role,
    deletedAt,
    createdAt: new Date(),
  });

  beforeEach(() => {
    vi.resetAllMocks();
    repo.updateRole.mockImplementation((id: string, role: string) => ({
      ...account(role),
      id,
    }));
  });

  it('lets an admin or root promote a regular user', async () => {
    for (const actor of [admin, root]) {
      repo.findById.mockResolvedValue(account('user'));
      await expect(
        service.changeRole(actor, 'target-1', 'admin'),
      ).resolves.toMatchObject({ role: 'admin' });
    }
  });

  it('only lets root remove administrator privileges', async () => {
    repo.findById.mockResolvedValue(account('admin'));
    await expect(service.changeRole(admin, 'target-1', 'user')).rejects.toThrow(
      'Only root can remove administrator privileges',
    );
    await expect(
      service.changeRole(root, 'target-1', 'user'),
    ).resolves.toMatchObject({ role: 'user' });
  });

  it('never changes or deletes the root account', async () => {
    repo.findById.mockResolvedValue(account('root'));
    await expect(service.changeRole(root, 'target-1', 'user')).rejects.toThrow(
      'The root account cannot be changed',
    );
    await expect(service.deleteAccount('target-1')).rejects.toThrow(
      'The root account cannot be changed',
    );
    expect(repo.updateRole).not.toHaveBeenCalled();
    expect(repo.softDelete).not.toHaveBeenCalled();
  });

  it('deletes regular users only', async () => {
    repo.findById.mockResolvedValue(account('user'));
    await service.deleteAccount('target-1');
    expect(repo.softDelete).toHaveBeenCalledWith('target-1');

    repo.findById.mockResolvedValue(account('admin'));
    await expect(service.deleteAccount('target-1')).rejects.toThrow(
      'Only regular user accounts can be deleted',
    );
  });

  it('rejects missing or already deleted accounts and unknown roles', async () => {
    repo.findById.mockResolvedValue(account('user', new Date()));
    await expect(service.deleteAccount('target-1')).rejects.toThrow(
      'Account not found',
    );
    await expect(service.changeRole(root, 'target-1', 'root')).rejects.toThrow(
      'Role must be admin or user',
    );
  });
});
