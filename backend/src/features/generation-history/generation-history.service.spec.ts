import { GenerationHistoryService } from './generation-history.service.js';
import { GenerationHistoryController } from './generation-history.controller.js';
import type { GenerationHistoryRepository } from './generation-history.repository.js';
import type { AuthedRequest } from '../../services/auth/auth.guard.js';

describe('Generation history boundaries', () => {
  const repository = { create: vi.fn(), list: vi.fn() };
  const service = new GenerationHistoryService(
    repository as unknown as GenerationHistoryRepository,
  );
  const controller = new GenerationHistoryController(service);
  const user = { userId: 'user-1' } as AuthedRequest;
  beforeEach(() => vi.resetAllMocks());

  it('limits each page and scopes reads to the signed-in user', async () => {
    repository.list.mockResolvedValue(
      Array.from({ length: 26 }, (_, id) => ({ id })),
    );
    const result = await controller.list(user, '2');
    expect(repository.list).toHaveBeenCalledWith('user-1', 2, 25);
    expect(result.items).toHaveLength(25);
    expect(result.hasMore).toBe(true);
  });
  it.each(['0', '-1', '1.5', '10001', 'abc'])(
    'rejects invalid page %s',
    (page) => {
      expect(() => controller.list(user, page)).toThrow('page must be between');
      expect(repository.list).not.toHaveBeenCalled();
    },
  );
  it('reports save failures without claiming a Dashboard entry exists', async () => {
    repository.create.mockRejectedValue(new Error('Database down'));
    expect(
      await service.record('user-1', 'Booking', 'Description'),
    ).toMatchObject({ saved: false, saveError: expect.any(String) });
  });
  it('maps database read failures to a retryable error', async () => {
    repository.list.mockRejectedValue(new Error('Database down'));
    await expect(service.list('user-1', 1)).rejects.toThrow(
      'Unable to load generation history',
    );
  });
});
