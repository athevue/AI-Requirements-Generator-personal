import mammoth from 'mammoth';
import { PDFParse } from 'pdf-parse';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  BadRequestException,
  Body,
  Controller,
  Post,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { SummaryService } from './summary.service.js';
import { parseRequirementsDocument } from './requirements-contract.js';
import type { AuthedRequest } from '../auth/auth.guard.js';

@Controller('summary') // Creating summary endpoint URL path
export class SummaryController {
  constructor(private readonly summaryService: SummaryService) {}

  // Saves a generation the user kept after a similarity warning
  @Post('save')
  save(@Req() request: AuthedRequest, @Body() body: unknown) {
    const { summary, sourceName } = (body ?? {}) as Record<string, unknown>;
    if (sourceName !== undefined && typeof sourceName !== 'string') {
      throw new BadRequestException('sourceName must be text');
    }
    let document;
    try {
      document = parseRequirementsDocument(JSON.stringify(summary));
    } catch {
      throw new BadRequestException('summary must be a valid generation');
    }
    return this.summaryService.saveKept(
      request.userId,
      document,
      sourceName?.trim().slice(0, 255) || 'Text description',
    );
  }

  @Post()
  @UseInterceptors(
    // Accepts one file up to 10 MB and text plus an optional generation ID
    FileInterceptor('file', {
      limits: {
        fileSize: 10 * 1024 * 1024,
        fieldSize: 10 * 1024 * 1024,
        files: 1,
        fields: 2,
      },
    }),
  )
  async summarize(
    @Req() request: AuthedRequest,
    @Body('text') text: unknown,
    @UploadedFile() file?: { originalname: string; buffer: Buffer },
    @Body('generationId') generationId?: unknown,
  ) {
    if (
      generationId !== undefined &&
      (typeof generationId !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          generationId,
        ))
    ) {
      throw new BadRequestException('generationId must be a UUID');
    }
    if (file) {
      // Use one input source per request
      if (text !== undefined && text !== '') {
        throw new BadRequestException('Submit either text or a file, not both');
      }
      if (!file.buffer.length)
        throw new BadRequestException('The file is empty');
      const name = file.originalname.toLowerCase();
      if (name.endsWith('.pdf')) {
        // Basic check on the PDF signature, not a full validation
        if (file.buffer.subarray(0, 5).toString() !== '%PDF-') {
          throw new BadRequestException('The file is not a valid PDF');
        }
        const parser = new PDFParse({ data: file.buffer });
        try {
          const result = await parser.getText({ pageJoiner: '' });
          text = result.text;
        } catch {
          throw new BadRequestException(
            'The PDF could not be read. It may be damaged or password-protected.',
          );
        } finally {
          await parser.destroy();
        }
        if (typeof text !== 'string' || !text.trim()) {
          throw new BadRequestException(
            'The PDF contains no extractable text. Scanned PDFs need OCR; upload a text-based PDF, DOCX, or TXT file.',
          );
        }
      } else if (name.endsWith('.docx')) {
        try {
          const result = await mammoth.extractRawText({ buffer: file.buffer });
          text = result.value;
        } catch {
          throw new BadRequestException(
            'The file is not a valid readable DOCX',
          );
        }
      } else if (name.endsWith('.txt')) {
        // Decode TXT files so they can follow the same path as typed text
        try {
          text = new TextDecoder('utf-8', { fatal: true }).decode(file.buffer);
        } catch {
          throw new BadRequestException('TXT files must use UTF-8 encoding');
        }
      } else {
        throw new BadRequestException(
          'Only TXT, PDF, and DOCX files are supported',
        );
      }
    }
    if (typeof text !== 'string' || !text.trim()) {
      throw new BadRequestException('Text must be a non-empty string');
    }

    const wordCount = text.match(/\S+/g)?.length ?? 0;
    if (wordCount > 20_000) {
      const source = file ? 'The uploaded document contains' : 'Your description contains';
      throw new BadRequestException(
        `${source} ${wordCount.toLocaleString('en-US')} words. The limit is 20,000 words.`,
      );
    }

    // Returning generated summary as JSON for the frontend to fetch
    return this.summaryService.summarize(
      text.trim(),
      request.userId,
      file?.originalname,
      generationId,
    );
  }
}
