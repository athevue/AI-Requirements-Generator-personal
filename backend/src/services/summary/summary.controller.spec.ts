import { readFileSync } from 'node:fs';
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
  it('passes PDF bytes to the document summarizer', async () => {
    const buffer = Buffer.from('%PDF-1.7\nfixture');
    expect(
      await controller.summarize(request, undefined, {
        originalname: 'notes.pdf',
        buffer,
      }),
    ).toEqual({ summary: 'PDF summary' });
    expect(summarizePdf).toHaveBeenCalledWith(buffer, 'user-1', 'notes.pdf');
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
