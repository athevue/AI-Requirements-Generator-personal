import { SummaryService } from './summary.service.js';

describe('SummaryService OpenRouter', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubEnv('OPENROUTER_API_KEY', 'test-key');
    vi.stubEnv('OPENROUTER_MODEL', '');
    vi.stubEnv('OPENROUTER_FALLBACK_MODEL', '');
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  function succeed() {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: ' Summary ' } }],
        }),
      ),
    );
  }
  function body() {
    return JSON.parse(fetchMock.mock.calls[0][1].body);
  }
  it('sends authenticated text with instructions and ordered fallback models', async () => {
    succeed();
    await expect(new SummaryService().summarize('Build an app')).resolves.toBe(
      'Summary',
    );
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://openrouter.ai/api/v1/chat/completions',
    );
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe(
      'Bearer test-key',
    );
    expect(body()).toMatchObject({
      models: ['google/gemini-3.5-flash-lite', 'google/gemini-3.5-flash'],
      messages: [
        {
          role: 'system',
          content: expect.stringContaining('Feature > Backlog Item > Task'),
        },
        { role: 'user', content: 'Build an app' },
      ],
    });
  });
  it('uses configured models', async () => {
    vi.stubEnv('OPENROUTER_MODEL', 'primary');
    vi.stubEnv('OPENROUTER_FALLBACK_MODEL', 'backup');
    succeed();
    await new SummaryService().summarize('text');
    expect(body().models).toEqual(['primary', 'backup']);
  });
  it('sends PDF bytes in the OpenRouter file format', async () => {
    succeed();
    const pdf = Buffer.from('%PDF-1.7 test');
    await expect(new SummaryService().summarizePdf(pdf)).resolves.toBe(
      'Summary',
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
    await expect(new SummaryService().summarize('text')).rejects.toMatchObject({
      status: 502,
    });
  });
  it('handles network failures and timeouts', async () => {
    fetchMock.mockRejectedValue(new Error('connection failed'));
    await expect(new SummaryService().summarize('text')).rejects.toThrow(
      'Unable to generate a summary',
    );
  });
  it('requires a key at startup', () => {
    vi.stubEnv('OPENROUTER_API_KEY', '');
    expect(() => new SummaryService()).toThrow(
      'OPENROUTER_API_KEY is required',
    );
  });
});
