import { readFileSync } from 'node:fs';
import { PDFParse } from 'pdf-parse';
import { SummaryController } from './summary.controller.js';
import { SummaryService } from './summary.service.js';
import type { AuthedRequest } from '../auth/auth.guard.js';
const request = { userId: 'user-1' } as AuthedRequest;

describe('SummaryController uploads', () => {
  // Fake service responses so tests do not call Gemini
  const summarize = vi.fn().mockResolvedValue({ summary: 'Text summary' });
  const summarizePdf = vi.fn().mockResolvedValue({ summary: 'PDF summary' });
  const controller = new SummaryController({
    summarize,
    summarizePdf,
  } as unknown as SummaryService);

  // Clear previous calls so each test runs independently
  beforeEach(() => vi.clearAllMocks());

  // Check that invalid files are rejected before reaching Gemini
  it('decodes TXT and summarizes its contents', async () => {
    expect(
      await controller.summarize(request, undefined, {
        originalname: 'notes.txt',
        buffer: Buffer.from(' Notes '),
      }),
    ).toEqual({ summary: 'Text summary' });
    expect(summarize).toHaveBeenCalledWith('Notes', 'user-1', 'notes.txt');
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
    expect(summarize).toHaveBeenCalledWith(text, 'user-1', 'notes.pdf');
    expect(summarizePdf).not.toHaveBeenCalled();
  });
  it.each([
    ['', 'no extractable text'],
    ['a'.repeat(20_001), '20,000 characters'],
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
    ['notes.txt', Buffer.from('a'.repeat(20_001))],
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
