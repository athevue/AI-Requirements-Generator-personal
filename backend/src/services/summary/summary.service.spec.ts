import { SummaryService } from './summary.service.js';
import type { GenerationHistoryService } from '../../features/generation-history/generation-history.service.js';

const { generateContent } = vi.hoisted(() => ({ generateContent: vi.fn() }));
vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = { generateContent };
  },
}));

describe('SummaryService titled generations', () => {
  const record = vi.fn();
  let service: SummaryService;
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv('GEMINI_API_KEY', 'test-key');
    vi.stubEnv('GEMINI_MODEL', 'test-model');
    service = new SummaryService({
      record,
    } as unknown as GenerationHistoryService);
    record.mockResolvedValue({ saved: true, entry: { id: 'generation-1' } });
  });
  afterEach(() => vi.unstubAllEnvs());

  it('generates title and requirements together, then saves metadata for the requester', async () => {
    generateContent.mockResolvedValue({
      text: JSON.stringify({
        title: ' Room booking ',
        summary: '- Feature: Search - Find rooms',
      }),
    });
    expect(await service.summarize('Find rooms', 'user-1')).toEqual({
      title: 'Room booking',
      summary: '- Feature: Search - Find rooms',
      saved: true,
      entry: { id: 'generation-1' },
    });
    expect(record).toHaveBeenCalledWith(
      'user-1',
      'Room booking',
      'Text description',
    );
    expect(generateContent).toHaveBeenCalledOnce();
  });

  it.each([
    'not JSON',
    '{}',
    '{"title":"","summary":"requirements"}',
    JSON.stringify({ title: 'x'.repeat(161), summary: 'requirements' }),
    '{"title":"A","summary":""}',
    'null',
  ])('does not save malformed AI output: %s', async (text) => {
    generateContent.mockResolvedValue({ text });
    await expect(service.summarize('source', 'user-1')).rejects.toThrow(
      'Unable to generate a summary',
    );
    expect(record).not.toHaveBeenCalled();
  });

  it('does not save a failed generation', async () => {
    generateContent.mockRejectedValue(new Error('Provider unavailable'));
    await expect(service.summarize('source', 'user-1')).rejects.toThrow();
    expect(record).not.toHaveBeenCalled();
  });

  it('preserves exportable requirements when saving fails', async () => {
    generateContent.mockResolvedValue({
      text: '{"title":"Booking","summary":"- Feature: Search - Find rooms"}',
    });
    record.mockResolvedValue({ saved: false, saveError: 'Could not save' });
    expect(
      await service.summarizePdf(Buffer.from('%PDF-'), 'user-2', 'booking.pdf'),
    ).toMatchObject({
      title: 'Booking',
      summary: '- Feature: Search - Find rooms',
      saved: false,
      saveError: 'Could not save',
    });
    expect(record).toHaveBeenCalledWith('user-2', 'Booking', 'booking.pdf');
  });
});
