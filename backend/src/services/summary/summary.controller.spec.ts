import { readFileSync } from 'node:fs';
import { PDFParse } from 'pdf-parse';
import mammoth from 'mammoth';
import { SummaryController } from './summary.controller.js';
import { SummaryService } from './summary.service.js';
import type { AuthedRequest } from '../auth/auth.guard.js';
const request = { userId: 'user-1' } as AuthedRequest;

describe('SummaryController uploads', () => {
  // Fake service responses so tests do not call Gemini
  const summarize = vi.fn().mockResolvedValue({ summary: 'Text summary' });
  const summarizePdf = vi.fn().mockResolvedValue({ summary: 'PDF summary' });
  const getOllamaConfig = vi.fn().mockReturnValue({
    systemPrompt: 'instructions',
    schema: {},
  });
  const saveOllamaResult = vi.fn().mockResolvedValue({ title: 'Saved' });
  const controller = new SummaryController({
    summarize,
    summarizePdf,
    getOllamaConfig,
    saveOllamaResult,
  } as unknown as SummaryService);

  // Clear previous calls so each test runs independently
  beforeEach(() => vi.clearAllMocks());

  it.each(['txt', 'pdf', 'docx'])(
    'extracts %s with existing tooling without calling the model',
    async (extension) => {
      const buffer =
        extension === 'pdf'
          ? readFileSync(
              new URL(
                '../../../../docs/test-documents-for-importing/StudyRoomExample.pdf',
                import.meta.url,
              ),
            )
          : extension === 'docx'
            ? readFileSync(
                new URL('./fixtures/requirements.docx', import.meta.url),
              )
            : Buffer.from(' TXT source ');
      const result = await controller.extract(undefined, {
        originalname: `source.${extension}`,
        buffer,
      });
      expect(result.text.trim().length).toBeGreaterThan(0);
      expect(result.text).toBe(result.text.trim());
      expect(summarize).not.toHaveBeenCalled();
    },
  );

  it('applies source validation to extraction without generation', async () => {
    await expect(controller.extract('word '.repeat(20_001))).rejects.toThrow(
      '20,000 words',
    );
    await expect(controller.extract('')).rejects.toThrow('non-empty string');
    await expect(
      controller.extract('text', {
        originalname: 'source.txt',
        buffer: Buffer.from('file'),
      }),
    ).rejects.toThrow('either text or a file');
    expect(summarize).not.toHaveBeenCalled();
  });

  it('returns shared Ollama generation instructions and schema', () => {
    expect(controller.getOllamaConfig()).toEqual({
      systemPrompt: 'instructions',
      schema: {},
    });
  });

  it('validates and saves a local Ollama result', async () => {
    const id = '00000000-0000-4000-8000-000000000001';
    await controller.saveOllamaResult(request, {
      output: ' {"requirements":true} ',
      sourceName: 'notes.txt',
      generationId: id,
    });
    expect(saveOllamaResult).toHaveBeenCalledWith(
      '{"requirements":true}',
      'user-1',
      'notes.txt',
      id,
    );
  });

  it.each([
    null,
    [],
    {},
    { output: '' },
    { output: 42 },
    { output: 'valid', sourceName: '' },
    { output: 'valid', sourceName: 'x'.repeat(256) },
    { output: 'valid', generationId: 'bad-id' },
  ])('rejects invalid Ollama result requests', async (body) => {
    expect(() => controller.saveOllamaResult(request, body)).toThrow();
    expect(saveOllamaResult).not.toHaveBeenCalled();
  });

  it.each(['typed text', 'TXT upload', 'DOCX upload'])(
    'accepts a 20,000-word transcript from %s even when over 20,000 characters',
    async (source) => {
      const text = `  ${Array.from({ length: 20_000 }, () => 'transcript').join('\n\t ')}  `;
      const extraction = vi
        .spyOn(mammoth, 'extractRawText')
        .mockResolvedValue({ value: text, messages: [] });
      try {
        const filename =
          source === 'DOCX upload' ? 'meeting.docx' : 'meeting.txt';
        await controller.summarize(
          request,
          source === 'typed text' ? text : undefined,
          source === 'typed text'
            ? undefined
            : { originalname: filename, buffer: Buffer.from(text) },
        );
        expect(summarize).toHaveBeenCalledWith(
          text.trim(),
          'user-1',
          source === 'typed text' ? undefined : filename,
          undefined,
        );
      } finally {
        extraction.mockRestore();
      }
    },
  );

  it('reports the extracted DOCX word count when the limit is exceeded', async () => {
    const extraction = vi.spyOn(mammoth, 'extractRawText').mockResolvedValue({
      value: 'word '.repeat(20_001),
      messages: [],
    });
    try {
      await expect(
        controller.summarize(request, undefined, {
          originalname: 'meeting.docx',
          buffer: Buffer.from('document'),
        }),
      ).rejects.toThrow(
        'The uploaded document contains 20,001 words. The limit is 20,000 words.',
      );
      expect(summarize).not.toHaveBeenCalled();
    } finally {
      extraction.mockRestore();
    }
  });

  // Check that invalid files are rejected before reaching Gemini
  it('decodes TXT and summarizes its contents', async () => {
    expect(
      await controller.summarize(request, undefined, {
        originalname: 'notes.txt',
        buffer: Buffer.from(' Notes '),
      }),
    ).toEqual({ summary: 'Text summary' });
    expect(summarize).toHaveBeenCalledWith(
      'Notes',
      'user-1',
      'notes.txt',
      undefined,
    );
  });
  it('extracts the sample PDF locally and sends only text to AI', async () => {
    const buffer = readFileSync(
      new URL(
        '../../../../docs/test-documents-for-importing/StudyRoomExample.pdf',
        import.meta.url,
      ),
    );
    expect(
      await controller.summarize(request, undefined, {
        originalname: 'notes.pdf',
        buffer,
      }),
    ).toEqual({ summary: 'Text summary' });
    const text = summarize.mock.calls[0][0];
    expect(text).toMatch(/study/i);
    expect(text.length).toBeGreaterThan(100);
    expect(summarize).toHaveBeenCalledWith(
      text,
      'user-1',
      'notes.pdf',
      undefined,
    );
    expect(summarizePdf).not.toHaveBeenCalled();
  });
  it.each([
    ['', 'no extractable text'],
    ['word '.repeat(20_001), '20,000 words'],
  ])('rejects unusable extracted PDF text', async (text, message) => {
    const extraction = vi
      .spyOn(PDFParse.prototype, 'getText')
      .mockResolvedValue({ text } as Awaited<ReturnType<PDFParse['getText']>>);
    const cleanup = vi.spyOn(PDFParse.prototype, 'destroy').mockResolvedValue();
    try {
      await expect(
        controller.summarize(request, undefined, {
          originalname: 'notes.pdf',
          buffer: Buffer.from('%PDF-1.7'),
        }),
      ).rejects.toThrow(message);
      expect(summarize).not.toHaveBeenCalled();
      expect(summarizePdf).not.toHaveBeenCalled();
      expect(cleanup).toHaveBeenCalled();
    } finally {
      extraction.mockRestore();
      cleanup.mockRestore();
    }
  });
  it('extracts DOCX paragraphs and tables before sending text to AI', async () => {
    const buffer = readFileSync(
      new URL('./fixtures/requirements.docx', import.meta.url),
    );
    expect(
      await controller.summarize(request, undefined, {
        originalname: 'requirements.DOCX',
        buffer,
      }),
    ).toEqual({ summary: 'Text summary' });
    expect(summarize).toHaveBeenCalledWith(
      'Users can create scenarios.\n\nScenario names must be unique.',
      'user-1',
      'requirements.DOCX',
      undefined,
    );
    expect(summarizePdf).not.toHaveBeenCalled();
  });
  it.each(['bad-id', '', ['00000000-0000-0000-0000-000000000000'], 42])(
    'rejects invalid generation IDs',
    async (id) => {
      await expect(
        controller.summarize(request, 'Source', undefined, id),
      ).rejects.toThrow('generationId must be a UUID');
      expect(summarize).not.toHaveBeenCalled();
    },
  );
  it('passes the existing generation ID for text and PDF input', async () => {
    const id = '00000000-0000-4000-8000-000000000001';
    await controller.summarize(request, 'Source', undefined, id);
    expect(summarize).toHaveBeenCalledWith('Source', 'user-1', undefined, id);
    const buffer = readFileSync(
      new URL(
        '../../../../docs/test-documents-for-importing/StudyRoomExample.pdf',
        import.meta.url,
      ),
    );
    await controller.summarize(
      request,
      undefined,
      { originalname: 'source.pdf', buffer },
      id,
    );
    expect(summarize).toHaveBeenLastCalledWith(
      expect.stringMatching(/study/i),
      'user-1',
      'source.pdf',
      id,
    );
    expect(summarizePdf).not.toHaveBeenCalled();
  });
  it.each([
    ['notes.docx', Buffer.from('not a DOCX')],
    ['notes.docx', Buffer.alloc(0)],
    ['notes.doc', Buffer.from('legacy document')],
    ['notes.pdf', Buffer.from('not a PDF')],
    ['notes.pdf', Buffer.from('%PDF-1.7\ncorrupted')],
    ['notes.exe', Buffer.from('content')],
    ['notes.txt', Buffer.alloc(0)],
    ['notes.txt', Buffer.from([255])],
    ['notes.txt', Buffer.from('word '.repeat(20_001))],
  ])(
    'rejects invalid upload %s before calling Gemini',
    async (originalname, buffer) => {
      await expect(
        controller.summarize(request, undefined, { originalname, buffer }),
      ).rejects.toThrow();
      expect(summarize).not.toHaveBeenCalled();
      expect(summarizePdf).not.toHaveBeenCalled();
    },
  );
});

describe('SummaryController Keep New Generation', () => {
  const saveKept = vi.fn().mockResolvedValue({ saved: true });
  const controller = new SummaryController({
    saveKept,
  } as unknown as SummaryService);
  const document = {
    schemaVersion: 1,
    title: 'Room Booking',
    description: 'Book rooms',
    features: [
      {
        title: 'Booking',
        description: 'Reserve rooms',
        priority: 1,
        effort: 5,
        businessValue: 80,
        timeCriticality: 60,
        pbis: [
          {
            id: 'PBI-1',
            title: 'Reserve',
            description: 'Pick a room',
            priority: 1,
            effort: 3,
            businessValue: 70,
            timeCriticality: 50,
            dependsOn: [],
            tasks: [
              {
                title: 'Form',
                description: 'Fields',
                priority: 2,
                remainingWork: 4,
              },
            ],
          },
        ],
      },
    ],
  };
  beforeEach(() => vi.clearAllMocks());

  it('saves a valid generation with its source name', async () => {
    await controller.save(request, {
      summary: document,
      sourceName: ' notes.txt ',
    });
    expect(saveKept).toHaveBeenCalledWith('user-1', document, 'notes.txt');
  });
  it('rejects content that is not a valid generation', () => {
    expect(() => controller.save(request, { summary: { title: 'x' } })).toThrow(
      'summary must be a valid generation',
    );
    expect(() =>
      controller.save(request, { summary: document, sourceName: 5 }),
    ).toThrow('sourceName must be text');
    expect(saveKept).not.toHaveBeenCalled();
  });
});
