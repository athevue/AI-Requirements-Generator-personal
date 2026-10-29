import bcrypt from 'bcryptjs';
import type { User } from '../../database/schema/index.js';
import { AuthService } from './auth.service.js';
import type { UsersRepository } from './users.repository.js';

describe('AuthService', () => {
  // A fake repository so the tests don't need a real database
  const repo = { findByEmail: vi.fn(), create: vi.fn() };
  const service = new AuthService(repo as unknown as UsersRepository);

  const savedUser = (passwordHash: string): User => ({
    id: '1',
    email: 'warif@example.com',
    passwordHash,
    role: 'user',
    disabledAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  beforeEach(() => vi.resetAllMocks());

  it('signup hashes the password and never returns it', async () => {
    repo.findByEmail.mockResolvedValue(undefined);
    repo.create.mockImplementation((user: { passwordHash: string }) =>
      savedUser(user.passwordHash),
    );

    const result = await service.signup({
      email: ' Warif@Example.com ',
      password: 'Hunter22abc!',
    });

    const saved = repo.create.mock.calls[0][0];
    expect(saved.email).toBe('warif@example.com');
    expect(saved.passwordHash).not.toBe('Hunter22abc!');
    expect(await bcrypt.compare('Hunter22abc!', saved.passwordHash)).toBe(true);
    expect(result).toEqual({
      id: '1',
      email: 'warif@example.com',
      role: 'user',
    });
  });

  it('signup rejects bad input before touching the database', async () => {
    await expect(
      service.signup({ email: 'not-an-email', password: 'Hunter22abc!' }),
    ).rejects.toThrow('Enter a valid email address');
    await expect(
      service.signup({ email: 'a@b.co', password: 'short' }),
    ).rejects.toThrow('at least 8 characters');
    expect(repo.findByEmail).not.toHaveBeenCalled();
  });

  it('signup rejects a password missing any rule', async () => {
    const cases = [
      ['Hunt2!', 'at least 8 characters'],
      ['hunter22abc!', 'an uppercase letter'],
      ['Hunterabc!', 'a number'],
      ['Hunter22abc', 'a special character'],
    ];
    for (const [password, missing] of cases) {
      await expect(
        service.signup({ email: 'a@b.co', password }),
      ).rejects.toThrow(missing);
    }
    expect(repo.findByEmail).not.toHaveBeenCalled();
  });

  it('signup rejects an email that is already registered', async () => {
    repo.findByEmail.mockResolvedValue(savedUser('hash'));
    await expect(
      service.signup({ email: 'warif@example.com', password: 'Hunter22abc!' }),
    ).rejects.toMatchObject({
      response: { field: 'email', message: 'This email is already registered' },
    });
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('login works with the right password', async () => {
    repo.findByEmail.mockResolvedValue(
      savedUser(await bcrypt.hash('Hunter22abc!', 10)),
    );
    const user = await service.login({
      email: 'Warif@Example.com',
      password: 'Hunter22abc!',
    });
    expect(repo.findByEmail).toHaveBeenCalledWith('warif@example.com');
    expect(user).toEqual({
      id: '1',
      email: 'warif@example.com',
      role: 'user',
    });
  });

  it('login fails the same way for a wrong password or a missing account', async () => {
    repo.findByEmail.mockResolvedValue(
      savedUser(await bcrypt.hash('Hunter22abc!', 10)),
    );
    await expect(
      service.login({ email: 'warif@example.com', password: 'wrong-pass' }),
    ).rejects.toThrow('Invalid email or password');

    repo.findByEmail.mockResolvedValue(undefined);
    await expect(
      service.login({ email: 'nobody@example.com', password: 'Hunter22abc!' }),
    ).rejects.toThrow('Invalid email or password');
  });

  it('tells a disabled account so only after the right password', async () => {
    const hash = await bcrypt.hash('Hunter22abc!', 10);
    repo.findByEmail.mockResolvedValue({
      ...savedUser(hash),
      disabledAt: new Date(),
    });
    await expect(
      service.login({ email: 'warif@example.com', password: 'wrong-pass' }),
    ).rejects.toThrow('Invalid email or password');
    await expect(
      service.login({ email: 'warif@example.com', password: 'Hunter22abc!' }),
    ).rejects.toThrow('This account has been disabled');
  });
});
