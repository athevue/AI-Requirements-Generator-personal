import bcrypt from 'bcryptjs';
import type { User } from '../../database/schema/index.js';
import { AuthService } from './auth.service.js';
import type { UsersRepository } from './users.repository.js';

describe('AuthService', () => {
  // A fake repository so the tests don't need a real database
  const repo = { findByEmailOrUsername: vi.fn(), create: vi.fn() };
  const service = new AuthService(repo as unknown as UsersRepository);

  const savedUser = (passwordHash: string): User => ({
    id: '1',
    email: 'warif@example.com',
    username: 'warif_h',
    passwordHash,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  beforeEach(() => vi.resetAllMocks());

  it('signup hashes the password and never returns it', async () => {
    repo.findByEmailOrUsername.mockResolvedValue(undefined);
    repo.create.mockImplementation((user: { passwordHash: string }) =>
      savedUser(user.passwordHash),
    );

    const result = await service.signup({
      email: ' Warif@Example.com ',
      username: 'Warif_H',
      password: 'hunter22abc',
    });

    const saved = repo.create.mock.calls[0][0];
    expect(saved.email).toBe('warif@example.com');
    expect(saved.passwordHash).not.toBe('hunter22abc');
    expect(await bcrypt.compare('hunter22abc', saved.passwordHash)).toBe(true);
    expect(result).toEqual({
      id: '1',
      email: 'warif@example.com',
      username: 'warif_h',
    });
  });

  it('signup rejects bad input before touching the database', async () => {
    await expect(
      service.signup({
        email: 'not-an-email',
        username: 'warif_h',
        password: 'hunter22abc',
      }),
    ).rejects.toThrow('Enter a valid email address');
    await expect(
      service.signup({
        email: 'a@b.co',
        username: 'warif_h',
        password: 'short',
      }),
    ).rejects.toThrow('at least 8 characters');
    expect(repo.findByEmailOrUsername).not.toHaveBeenCalled();
  });

  it('signup rejects an email or username that is taken', async () => {
    repo.findByEmailOrUsername.mockResolvedValue(savedUser('hash'));
    await expect(
      service.signup({
        email: 'warif@example.com',
        username: 'warif_h',
        password: 'hunter22abc',
      }),
    ).rejects.toThrow('already exists');
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('login works with the right password', async () => {
    repo.findByEmailOrUsername.mockResolvedValue(
      savedUser(await bcrypt.hash('hunter22abc', 10)),
    );
    const user = await service.login({
      identifier: 'warif_h',
      password: 'hunter22abc',
    });
    expect(user.username).toBe('warif_h');
  });

  it('login fails the same way for a wrong password or a missing account', async () => {
    repo.findByEmailOrUsername.mockResolvedValue(
      savedUser(await bcrypt.hash('hunter22abc', 10)),
    );
    await expect(
      service.login({ identifier: 'warif_h', password: 'wrong-pass' }),
    ).rejects.toThrow('Invalid email/username or password');

    repo.findByEmailOrUsername.mockResolvedValue(undefined);
    await expect(
      service.login({ identifier: 'nobody', password: 'hunter22abc' }),
    ).rejects.toThrow('Invalid email/username or password');
  });
});
