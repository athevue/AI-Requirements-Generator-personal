import type { GenerationHistoryService } from '../../features/generation-history/generation-history.service.js';
import { SummaryService } from './summary.service.js';

describe('SummaryService OpenRouter', () => {
  const fetchMock = vi.fn();
  const record = vi.fn();
  const requireOwned = vi.fn();
  const ollamaDocument = {
    schemaVersion: 1,
    title: 'Room Booking',
    description: 'Book rooms.',
    features: [
      {
        title: 'Room Booking',
        description: 'Book rooms.',
        priority: 1,
        effort: 3,
        businessValue: 80,
        timeCriticality: 50,
        pbis: [
          {
            id: 'PBI-1',
            title: 'Create a booking',
            description: 'Create a room booking.',
            priority: 1,
            effort: 3,
            businessValue: 80,
            timeCriticality: 50,
            dependsOn: [],
            tasks: [
              {
                title: 'Add booking form',
                description: 'Implement the booking form.',
                priority: 1,
                remainingWork: 4,
              },
            ],
          },
        ],
      },
    ],
  };
  function service() {
    return new SummaryService({
      record,
      requireOwned,
    } as unknown as GenerationHistoryService);
  }
  beforeEach(() => {
    vi.stubEnv('OPENROUTER_API_KEY', 'test-key');
    vi.stubEnv('OPENROUTER_MODEL', '');
    vi.stubEnv('OPENROUTER_FALLBACK_MODEL', '');
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    requireOwned.mockReset().mockResolvedValue(undefined);
    record
      .mockReset()
      .mockResolvedValue({ saved: true, entry: { id: 'generation-1' } });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  function succeed() {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  title: ' Room Booking ',
                  summary: ' Summary ',
                }),
              },
            },
          ],
        }),
      ),
    );
  }
  function body() {
    return JSON.parse(fetchMock.mock.calls[0][1].body);
  }
  it('sends authenticated text with instructions and ordered fallback models', async () => {
    succeed();
    await expect(
      service().summarize('Build an app', 'user-1'),
    ).resolves.toMatchObject({
      title: 'Room Booking',
      summary: 'Summary',
      saved: true,
    });
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://openrouter.ai/api/v1/chat/completions',
    );
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe(
      'Bearer test-key',
    );
    expect(record).toHaveBeenCalledWith(
      'user-1',
      'Room Booking',
      'Text description',
      'Summary',
      undefined,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(body()).toMatchObject({
      response_format: {
        type: 'json_schema',
        json_schema: { schema: { required: ['title', 'summary'] } },
      },
      provider: { require_parameters: true },
      models: ['google/gemini-3.8-flash', 'openai/gpt-4o-mini'],
      messages: [
        {
          role: 'system',
          content: expect.stringContaining('Feature > Backlog Item > Task'),
        },
        { role: 'user', content: 'Build an app' },
      ],
    });
  });
  it('checks ownership before generating and passes the ID to persistence', async () => {
    succeed();
    await service().summarize(
      'Source',
      'user-1',
      'Text description',
      'existing-id',
    );
    expect(requireOwned).toHaveBeenCalledWith('user-1', 'existing-id');
    expect(record).toHaveBeenCalledWith(
      'user-1',
      'Room Booking',
      'Text description',
      'Summary',
      'existing-id',
    );
    requireOwned.mockRejectedValueOnce(new Error('Generation not found'));
    fetchMock.mockClear();
    record.mockClear();
    await expect(
      service().summarize(
        'Source',
        'user-2',
        'Text description',
        'existing-id',
      ),
    ).rejects.toThrow('Generation not found');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });
  it('does not update the saved generation after AI failure', async () => {
    fetchMock.mockRejectedValueOnce(new Error('Offline'));
    await expect(
      service().summarize(
        'Source',
        'user-1',
        'Text description',
        'existing-id',
      ),
    ).rejects.toThrow();
    expect(record).not.toHaveBeenCalled();
  });
  it('uses configured models', async () => {
    vi.stubEnv('OPENROUTER_MODEL', 'primary');
    vi.stubEnv('OPENROUTER_FALLBACK_MODEL', 'backup');
    succeed();
    await service().summarize('text', 'user-1');
    expect(body().models).toEqual(['primary', 'backup']);
  });
  it('provides Ollama with the full schema including feature and dependency constraints', () => {
    expect(service().getOllamaConfig()).toEqual({
      systemPrompt: expect.stringContaining('Return ONLY one JSON object'),
      schema: expect.objectContaining({
        required: ['schemaVersion', 'title', 'description', 'features'],
        properties: expect.objectContaining({
          features: expect.objectContaining({
            maxItems: 1,
            items: expect.objectContaining({
              properties: expect.objectContaining({
                pbis: expect.objectContaining({
                  items: expect.objectContaining({
                    properties: expect.objectContaining({
                      dependsOn: expect.objectContaining({
                        items: { type: 'string', pattern: '^PBI-[1-9][0-9]*$' },
                      }),
                    }),
                  }),
                }),
              }),
            }),
          }),
        }),
      }),
    });
  });
  it('validates and saves an Ollama result to the signed-in user history', async () => {
    const output = JSON.stringify(ollamaDocument);
    await expect(
      service().saveOllamaResult(output, 'user-1', 'notes.txt'),
    ).resolves.toMatchObject({
      title: 'Room Booking',
      summary: ollamaDocument,
      saved: true,
    });
    expect(record).toHaveBeenCalledWith(
      'user-1',
      'Room Booking',
      'notes.txt',
      output,
      undefined,
    );
  });
  it('checks ownership and rejects invalid Ollama output without saving', async () => {
    const id = '00000000-0000-4000-8000-000000000001';
    await expect(
      service().saveOllamaResult(
        JSON.stringify(ollamaDocument),
        'user-1',
        'notes.txt',
        id,
      ),
    ).resolves.toMatchObject({ saved: true });
    expect(requireOwned).toHaveBeenCalledWith('user-1', id);

    record.mockClear();
    await expect(
      service().saveOllamaResult('not JSON', 'user-1'),
    ).rejects.toMatchObject({ status: 400 });
    expect(record).not.toHaveBeenCalled();
  });
  it('sends PDF bytes in the OpenRouter file format', async () => {
    succeed();
    const pdf = Buffer.from('%PDF-1.7 test');
    await expect(
      service().summarizePdf(pdf, 'user-1', 'source.pdf'),
    ).resolves.toMatchObject({ title: 'Room Booking', summary: 'Summary' });
    expect(record).toHaveBeenCalledWith(
      'user-1',
      'Room Booking',
      'source.pdf',
      'Summary',
      undefined,
    );
    expect(body().messages[1].content[1]).toEqual({
      type: 'file',
      file: {
        filename: 'requirements.pdf',
        file_data: `data:application/pdf;base64,${pdf.toString('base64')}`,
      },
    });
  });
  it.each([
    [503, { error: { message: 'Unavailable' } }],
    [200, { error: { message: 'Failed' } }],
    [200, { choices: [{ message: { content: ' ' } }] }],
    [200, { choices: [{ message: { content: 42 } }] }],
  ])('rejects unsuccessful responses (%s)', async (status, result) => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify(result), { status }),
    );
    await expect(service().summarize('text', 'user-1')).rejects.toMatchObject({
      status: 502,
    });
    expect(record).not.toHaveBeenCalled();
  });
  it.each([
    new Error('connection failed'),
    new DOMException('request timed out', 'TimeoutError'),
  ])('does not save after a network failure or timeout: %s', async (error) => {
    fetchMock.mockRejectedValue(error);
    await expect(service().summarize('text', 'user-1')).rejects.toThrow(
      'Unable to generate a summary',
    );
    expect(record).not.toHaveBeenCalled();
  });
  it.each([
    'invalid JSON',
    'null',
    JSON.stringify({ title: '', summary: 'text' }),
    JSON.stringify({ title: 'x'.repeat(161), summary: 'text' }),
    JSON.stringify({ title: 'Title', summary: ' ' }),
  ])('does not save invalid generated content: %s', async (content) => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ choices: [{ message: { content } }] })),
    );
    await expect(service().summarize('text', 'user-1')).rejects.toMatchObject({
      status: 502,
    });
    expect(record).not.toHaveBeenCalled();
  });
  it('preserves generated content when saving fails', async () => {
    succeed();
    record.mockResolvedValue({ saved: false, saveError: 'Unable to save' });
    await expect(service().summarize('text', 'user-1')).resolves.toMatchObject({
      title: 'Room Booking',
      summary: 'Summary',
      saved: false,
    });
  });
  it('keeps the 60-second timeout', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    try {
      succeed();
      await service().summarize('text', 'user-1');
      expect(timeout).toHaveBeenCalledWith(60_000);
    } finally {
      timeout.mockRestore();
    }
  });
  it('requires a key at startup', () => {
    vi.stubEnv('OPENROUTER_API_KEY', '');
    expect(() => service()).toThrow('OPENROUTER_API_KEY is required');
  });
});
