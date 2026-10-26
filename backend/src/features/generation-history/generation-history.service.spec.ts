import { GenerationHistoryService } from './generation-history.service.js';
import { GenerationHistoryController } from './generation-history.controller.js';
import type { GenerationHistoryRepository } from './generation-history.repository.js';
import type { AuthedRequest } from '../../services/auth/auth.guard.js';

describe('Generation history boundaries', () => {
  const repository = {
    create: vi.fn(),
    list: vi.fn(),
    findOwned: vi.fn(),
    update: vi.fn(),
    detail: vi.fn(),
  };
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
      await service.record('user-1', 'Booking', 'Description', 'Requirements'),
    ).toMatchObject({ saved: false, saveError: expect.any(String) });
  });
  it('updates the requested entry without inserting a duplicate', async () => {
    repository.update.mockResolvedValue({ id: 'existing' });
    expect(
      await service.record(
        'user-1',
        'New title',
        'Source',
        'Requirements',
        'existing',
      ),
    ).toEqual({ saved: true, entry: { id: 'existing' } });
    expect(repository.update).toHaveBeenCalledWith(
      'user-1',
      'existing',
      'New title',
      'Source',
      'Requirements',
    );
    expect(repository.create).not.toHaveBeenCalled();
  });
  it('never inserts when an update has no matching owned entry', async () => {
    repository.update.mockResolvedValue(undefined);
    expect(
      await service.record(
        'user-1',
        'Title',
        'Source',
        'Requirements',
        'missing',
      ),
    ).toMatchObject({ saved: false });
    expect(repository.create).not.toHaveBeenCalled();
  });
  it('rejects missing or inaccessible IDs and handles lookup failure', async () => {
    repository.findOwned.mockResolvedValue(undefined);
    await expect(
      service.requireOwned('user-1', 'missing'),
    ).rejects.toMatchObject({ status: 404 });
    repository.findOwned.mockRejectedValueOnce(new Error('Database down'));
    await expect(
      service.requireOwned('user-1', 'missing'),
    ).rejects.toMatchObject({ status: 503 });
  });
  it('reads details only for the requester and distinguishes missing content from failure', async () => {
    const entry = { id: '00000000-0000-4000-8000-000000000001', summary: null };
    repository.detail.mockResolvedValue(entry);
    expect(await controller.detail(user, entry.id)).toEqual(entry);
    expect(repository.detail).toHaveBeenCalledWith('user-1', entry.id);
    expect(() => controller.detail(user, 'bad-id')).toThrow(
      'id must be a UUID',
    );
    repository.detail.mockResolvedValueOnce(undefined);
    await expect(service.detail('user-1', entry.id)).rejects.toMatchObject({
      status: 404,
    });
    repository.detail.mockRejectedValueOnce(new Error('Offline'));
    await expect(service.detail('user-1', entry.id)).rejects.toMatchObject({
      status: 503,
    });
  });
  it('maps database read failures to a retryable error', async () => {
    repository.list.mockRejectedValue(new Error('Database down'));
    await expect(service.list('user-1', 1)).rejects.toThrow(
      'Unable to load generation history',
    );
  });
  it('returns the saved summary for the requested user-scoped entry', async () => {
    repository.detail.mockResolvedValue({ summary: '- Feature: Booking' });
    await expect(service.detail('user-1', 'entry-1')).resolves.toEqual({
      summary: '- Feature: Booking',
    });
    expect(repository.detail).toHaveBeenCalledWith('user-1', 'entry-1');
  });
  it('reports missing or legacy summaries appropriately', async () => {
    repository.detail
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ summary: null });
    await expect(service.detail('user-1', 'missing')).rejects.toThrow(
      'Generation not found',
    );
    await expect(service.detail('user-1', 'legacy')).resolves.toEqual({
      summary: null,
    });
  });
  it('maps summary read failures to a retryable error', async () => {
    repository.detail.mockRejectedValue(new Error('Database down'));
    await expect(service.detail('user-1', 'entry-1')).rejects.toThrow(
      'Unable to load this generation',
    );
  });
});
