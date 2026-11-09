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
    createEdited: vi.fn(),
    updateEdited: vi.fn(),
    listForSimilarity: vi.fn(),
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
  it('checks similarity against only the signed-in user generations', async () => {
    const summary = 'Reserve meeting rooms online by floor';
    repository.listForSimilarity.mockResolvedValue([
      { id: 'rooms', title: 'Rooms', updatedAt: new Date(), summary },
    ]);
    const result = await service.checkSimilarity('user-1', summary);
    expect(repository.listForSimilarity).toHaveBeenCalledWith('user-1', 500);
    expect(result).toMatchObject({
      checked: true,
      matches: [{ id: 'rooms', score: 1 }],
    });
  });
  it('reports an unavailable similarity check instead of failing', async () => {
    repository.listForSimilarity.mockRejectedValue(new Error('Database down'));
    await expect(service.checkSimilarity('user-1', 'text')).resolves.toEqual({
      checked: false,
      matches: [],
    });
  });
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

  describe('edited requirements', () => {
    const id = '00000000-0000-4000-8000-000000000001';
    const row = {
      type: 'feature',
      label: 'Client-controlled label',
      title: '  Booking | Priority: 1  ',
      description:
        'Line one\n- Task: quoted "text" — with delimiters | Priority: 4',
      metrics: { Priority: '3', Effort: '8' },
    };
    const canonical = { ...row, label: 'Feature' };
    const serialized = JSON.stringify({
      format: 'requirements-v1',
      rows: [canonical],
    });

    it('stores lossless structured edits in the owned entry without replacing metadata', async () => {
      const entry = {
        id,
        title: 'Original title',
        sourceName: 'source.docx',
        summary: serialized,
      };
      repository.updateEdited.mockResolvedValue(entry);
      expect(
        await controller.update(user, id, {
          rows: [row],
          sourceName: 'ignored.txt',
        }),
      ).toEqual(entry);
      expect(repository.updateEdited).toHaveBeenCalledWith(
        'user-1',
        id,
        serialized,
      );
      expect(repository.createEdited).not.toHaveBeenCalled();
      expect(repository.update).not.toHaveBeenCalled();
    });

    it('creates missing generation history with bounded metadata and a returned detail', async () => {
      const entry = { id, title: 'Booking | Priority: 1', summary: serialized };
      repository.createEdited.mockResolvedValue(entry);
      expect(
        await controller.create(user, {
          rows: [row],
          sourceName: 'x'.repeat(300),
        }),
      ).toEqual(entry);
      expect(repository.createEdited).toHaveBeenCalledWith(
        'user-1',
        'Booking | Priority: 1',
        'x'.repeat(255),
        serialized,
      );
    });

    it('supports saving an empty, all-deleted state without fabricating requirements', async () => {
      repository.createEdited.mockResolvedValue({ id });
      await controller.create(user, { rows: [] });
      expect(repository.createEdited).toHaveBeenCalledWith(
        'user-1',
        'Edited requirements',
        'Edited requirements',
        JSON.stringify({ format: 'requirements-v1', rows: [] }),
      );
    });

    it('preserves legacy blank descriptions, free text and zero work estimates', async () => {
      repository.updateEdited.mockResolvedValue({ id });
      const rows = [
        { ...row, description: '', label: 'Feature' },
        {
          type: 'text',
          label: '',
          title: '',
          description: '  Notes\n\nUnstructured text | :  ',
          metrics: {},
        },
        {
          type: 'task',
          label: 'Task',
          title: 'Task',
          description: '',
          metrics: { 'Remaining Work': '0' },
        },
      ];
      await controller.update(user, id, { rows });
      expect(repository.updateEdited).toHaveBeenCalledWith(
        'user-1',
        id,
        JSON.stringify({ format: 'requirements-v1', rows }),
      );
    });

    it.each([
      undefined,
      {},
      { rows: null },
      { rows: [null] },
      { rows: [{ ...row, type: 'epic' }] },
      { rows: [{ ...row, title: '   ' }] },
      { rows: [{ ...row, title: 'x'.repeat(501) }] },
      { rows: [{ ...row, description: 123 }] },
      { rows: [{ ...row, description: 'x'.repeat(200_001) }] },
      { rows: [{ ...row, metrics: [] }] },
      { rows: [{ ...row, metrics: { Priority: '0' } }] },
      { rows: [{ ...row, metrics: { Priority: '5' } }] },
      { rows: [{ ...row, metrics: { Priority: 2 } }] },
      { rows: [{ ...row, metrics: { Effort: '4' } }] },
      { rows: [{ ...row, metrics: { 'Business Value': '101' } }] },
      { rows: [{ ...row, metrics: { 'Time Criticality': '0' } }] },
      { rows: [{ ...row, metrics: { 'Remaining Work': '4' } }] },
      { rows: [{ ...row, type: 'task', metrics: { 'Remaining Work': '-1' } }] },
      {
        rows: [{ ...row, type: 'task', metrics: { 'Remaining Work': '1.2' } }],
      },
      {
        rows: [
          {
            ...row,
            type: 'task',
            metrics: { 'Remaining Work': '9007199254740992' },
          },
        ],
      },
      { rows: [{ ...row, metrics: { Effort: 'NaN' } }] },
      { rows: [{ ...row, metrics: { unknown: '1' } }] },
      { rows: [{ ...row, type: 'text', metrics: { Priority: '2' } }] },
      { rows: [row], sourceName: 123 },
      { rows: Array.from({ length: 2001 }, () => row) },
      { rows: [{ ...row, description: 'word '.repeat(20_000) }] },
      {
        rows: Array.from({ length: 6 }, () => ({
          ...row,
          description: 'x'.repeat(200_000),
        })),
      },
    ])('rejects malformed or oversized edits before any write (%#)', (body) => {
      expect(() => controller.update(user, id, body)).toThrow();
      expect(repository.updateEdited).not.toHaveBeenCalled();
      expect(repository.createEdited).not.toHaveBeenCalled();
    });

    it('accepts the exact 20,000-word content boundary', async () => {
      repository.updateEdited.mockResolvedValue({ id });
      await controller.update(user, id, {
        rows: [{ ...row, title: 'Title', description: 'word '.repeat(19_999) }],
      });
      expect(repository.updateEdited).toHaveBeenCalledOnce();
    });

    it('validates IDs before writing and returns 404 for missing or foreign entries', async () => {
      expect(() => controller.update(user, 'bad-id', { rows: [row] })).toThrow(
        'id must be a UUID',
      );
      expect(repository.updateEdited).not.toHaveBeenCalled();
      repository.updateEdited.mockResolvedValue(undefined);
      await expect(
        controller.update(user, id, { rows: [row] }),
      ).rejects.toMatchObject({ status: 404 });
      expect(repository.createEdited).not.toHaveBeenCalled();
    });

    it('returns a retryable failure without false success when saving fails', async () => {
      repository.updateEdited.mockRejectedValue(new Error('Database down'));
      repository.createEdited.mockRejectedValue(new Error('Database down'));
      await expect(
        controller.update(user, id, { rows: [row] }),
      ).rejects.toMatchObject({ status: 503 });
      await expect(
        controller.create(user, { rows: [row] }),
      ).rejects.toMatchObject({ status: 503 });
      repository.createEdited.mockResolvedValue(undefined);
      await expect(controller.create(user, { rows: [] })).rejects.toMatchObject(
        { status: 503 },
      );
    });
  });
});
