import type { GenerationHistoryService } from '../../features/generation-history/generation-history.service.js';
import { SummaryService } from './summary.service.js';

describe('SummaryService OpenRouter', () => {
  const fetchMock = vi.fn();
  const record = vi.fn();
  const requireOwned = vi.fn();
  const checkSimilarity = vi.fn();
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
      checkSimilarity,
    } as unknown as GenerationHistoryService);
  }
  beforeEach(() => {
    vi.stubEnv('OPENROUTER_API_KEY', 'test-key');
    vi.stubEnv('OPENROUTER_MODEL', '');
    vi.stubEnv('OPENROUTER_FALLBACK_MODEL', '');
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    requireOwned.mockReset().mockResolvedValue(undefined);
    checkSimilarity
      .mockReset()
      .mockResolvedValue({ checked: true, matches: [] });
    record
      .mockReset()
      .mockResolvedValue({ saved: true, entry: { id: 'generation-1' } });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  // A minimal response that passes the requirements schema
  const document = {
    schemaVersion: 1,
    title: ' Room Booking ',
    description: 'Book meeting rooms',
    features: [
      {
        title: 'Room booking',
        description: 'Reserve rooms online',
        priority: 1,
        effort: 5,
        businessValue: 80,
        timeCriticality: 60,
        pbis: [
          {
            id: 'PBI-1',
            title: 'Reserve a room',
            description: 'Pick a room and time',
            priority: 1,
            effort: 3,
            businessValue: 70,
            timeCriticality: 50,
            dependsOn: [],
            tasks: [
              {
                title: 'Build the booking form',
                description: 'Room and time fields',
                priority: 2,
                remainingWork: 6,
              },
            ],
          },
        ],
      },
    ],
  };
  const stored = JSON.stringify(document);
  function succeed() {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify(document) } }],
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
      summary: document,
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
      stored,
      undefined,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(body()).toMatchObject({
      response_format: {
        type: 'json_schema',
        json_schema: {
          schema: { required: expect.arrayContaining(['title', 'features']) },
        },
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
      stored,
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
    ).resolves.toMatchObject({ title: 'Room Booking', summary: document });
    expect(record).toHaveBeenCalledWith(
      'user-1',
      'Room Booking',
      'source.pdf',
      stored,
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
      summary: document,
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
  it('returns possible matches without saving a new generation', async () => {
    succeed();
    const matches = [
      { id: 'saved-1', title: 'Rooms', updatedAt: new Date(), score: 0.8 },
    ];
    checkSimilarity.mockResolvedValue({ checked: true, matches });
    await expect(service().summarize('text', 'user-1')).resolves.toMatchObject({
      title: 'Room Booking',
      saved: false,
      matches,
    });
    expect(checkSimilarity).toHaveBeenCalledWith('user-1', stored);
    expect(record).not.toHaveBeenCalled();
  });
  it('saves when no match is found and when the check is unavailable', async () => {
    succeed();
    await expect(service().summarize('text', 'user-1')).resolves.toMatchObject({
      saved: true,
      matches: [],
      similarityChecked: true,
    });
    checkSimilarity.mockResolvedValue({ checked: false, matches: [] });
    succeed();
    await expect(service().summarize('text', 'user-1')).resolves.toMatchObject({
      saved: true,
      similarityChecked: false,
    });
    expect(record).toHaveBeenCalledTimes(2);
  });
  it('does not compare a regenerated draft with saved generations', async () => {
    succeed();
    await service().summarize('text', 'user-1', 'Text description', 'draft-1');
    expect(checkSimilarity).not.toHaveBeenCalled();
    expect(record).toHaveBeenCalledWith(
      'user-1',
      'Room Booking',
      'Text description',
      stored,
      'draft-1',
    );
  });
  it('holds a similar Ollama result unsaved like an OpenRouter one', async () => {
    const matches = [
      { id: 'saved-1', title: 'Rooms', updatedAt: new Date(), score: 0.9 },
    ];
    checkSimilarity.mockResolvedValue({ checked: true, matches });
    const output = JSON.stringify(ollamaDocument);
    await expect(
      service().saveOllamaResult(output, 'user-1', 'notes.txt'),
    ).resolves.toMatchObject({ title: 'Room Booking', saved: false, matches });
    expect(checkSimilarity).toHaveBeenCalledWith('user-1', output);
    expect(record).not.toHaveBeenCalled();
  });
  it('saves a kept generation separately', async () => {
    await service().saveKept('user-1', document as never, 'notes.txt');
    expect(record).toHaveBeenCalledWith(
      'user-1',
      'Room Booking',
      'notes.txt',
      stored,
    );
  });
  it('requires a key at startup', () => {
    vi.stubEnv('OPENROUTER_API_KEY', '');
    expect(() => service()).toThrow('OPENROUTER_API_KEY is required');
  });
});
