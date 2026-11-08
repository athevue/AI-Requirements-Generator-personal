import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { HomePage } from './home-page';

describe('HomePage', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });

  it('uses persisted edited rows for display/export and retains the generation ID for regeneration', async () => {
    const page = TestBed.createComponent(HomePage).componentInstance;
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(
        async () =>
          new Response(
            JSON.stringify({
              summary: 'Feature: Booking - Reserve rooms',
              saved: true,
              entry: { id: 'saved-generation' },
            }),
          ),
      );
    try {
      page['sourceText'].set('Build a booking app');
      await page['generateRequirements']();
      const rows = [
        {
          type: 'feature',
          label: 'Feature',
          title: 'Edited booking',
          description: 'Updated\ndescription',
          metrics: {},
        },
      ];
      const summary = JSON.stringify({ format: 'requirements-v1', rows });
      page['editorSaved']({
        id: 'saved-generation',
        title: 'Booking',
        sourceName: 'Text description',
        updatedAt: '2026-10-27T12:00:00Z',
        summary,
      });
      expect(page['requirementRows']()).toEqual(rows);
      expect(page['editorEntryId']()).toBe('saved-generation');
      expect(page['editStatus']()).toContain('saved to Dashboard');
      await page['generateRequirements']();
      expect((fetchMock.mock.calls[1][1]?.body as FormData).get('generationId')).toBe(
        'saved-generation',
      );
    } finally {
      fetchMock.mockRestore();
    }
  });

  it('accepts 20,000 whitespace-separated words and rejects larger descriptions', async () => {
    const page = TestBed.createComponent(HomePage).componentInstance;
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        new Response(JSON.stringify({ summary: 'Feature: Booking - Reserve rooms' })),
      );
    try {
      page['sourceText'].set('  one\n\ttwo   three  ');
      expect(page['sourceWordCount']()).toBe(3);
      page['sourceText'].set('transcript '.repeat(20_001));
      await page['generateRequirements']();
      expect(page['generationError']()).toContain('20,001 words');
      expect(fetchMock).not.toHaveBeenCalled();
      page['sourceText'].set('transcript '.repeat(20_000));
      await page['generateRequirements']();
      expect(fetchMock).toHaveBeenCalledOnce();
    } finally {
      fetchMock.mockRestore();
    }
  });

  it('warns on refresh only when the page contains work', () => {
    const page = TestBed.createComponent(HomePage).componentInstance;
    const warningShown = () => {
      const event = new Event('beforeunload', { cancelable: true });
      page['warnBeforeUnload'](event as BeforeUnloadEvent);
      return event.defaultPrevented;
    };
    expect(warningShown()).toBe(false);
    page['sourceText'].set('Build a booking app');
    expect(warningShown()).toBe(true);
    page['sourceText'].set('');
    page['generatedSummary'].set('Feature: Booking - Reserve rooms');
    expect(warningShown()).toBe(true);
  });

  it('shows the input and empty results areas', async () => {
    const fixture = TestBed.createComponent(HomePage);
    await fixture.whenStable();

    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('h1')?.textContent).toContain('Create Requirements');
    expect(page.querySelector('h1')?.closest('section')?.className).toContain('bg-white');
    expect(page.querySelector('#page-heading')?.parentElement?.textContent?.trim()).toBe(
      'Create Requirements',
    );
    expect(page.querySelector('textarea#source-text')).not.toBeNull();
    expect(page.querySelector('#results-heading')?.textContent).toContain('Generated requirements');
    expect(page.querySelector('#results button[title="Export is not available yet"]')).toBeNull();
    expect(page.textContent).not.toContain('Export');
    expect(page.textContent).toContain('No requirements yet');
  });

  it('formats generated requirements and removes the empty state', async () => {
    const summary = [
      '- Feature: Room Search - Find available rooms',
      '- Backlog Item: Filters - Filter by capacity',
      '  - Task: Empty state - Explain when no rooms match',
      'Additional context stays visible.',
    ].join('\n');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ title: 'Room booking draft', summary, saved: true }), {
        status: 200,
      }),
    );
    try {
      const fixture = TestBed.createComponent(HomePage);
      await fixture.whenStable();
      const page = fixture.nativeElement as HTMLElement;
      const input = page.querySelector<HTMLTextAreaElement>('#source-text')!;
      input.value = 'Build a room booking app';
      input.dispatchEvent(new Event('input'));
      const generate = Array.from(page.querySelectorAll('button')).find((button) =>
        button.textContent?.includes('Generate requirements'),
      )!;
      generate.click();
      await fixture.whenStable();

      const results = page.querySelector('#results')!;
      expect(fetchMock).toHaveBeenCalledOnce();
      expect(fetchMock).toHaveBeenCalledWith(
        'http://localhost:3000/summary',
        expect.objectContaining({ credentials: 'include' }),
      );
      expect(results.querySelector('h3')?.textContent).toBe('Feature: Room Search');
      expect(results.textContent).toContain('Filter by capacity');
      expect(results.textContent).toContain('Additional context stays visible.');
      expect(results.textContent).not.toContain('No requirements yet');
      expect(results.textContent).not.toContain('Your draft will appear');
      expect(results.textContent).toContain('Export');
      expect(results.textContent).not.toContain('Room booking draft');
      expect(results.textContent).not.toContain('Title and time saved to Dashboard.');
    } finally {
      fetchMock.mockRestore();
    }
  });
  it('reuses the saved ID, preserves it after failures, and resets for a changed source', async () => {
    const reply = (saved: boolean, summary = '- Feature: Booking - Find rooms') =>
      new Response(
        JSON.stringify({
          summary,
          saved,
          entry: saved ? { id: 'existing-id' } : undefined,
          saveError: 'Saving failed',
        }),
      );
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(reply(true))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'Provider failed' }), { status: 502 }),
      )
      .mockResolvedValueOnce(reply(false))
      .mockResolvedValueOnce(reply(true))
      .mockResolvedValueOnce(reply(true));
    try {
      const fixture = TestBed.createComponent(HomePage);
      await fixture.whenStable();
      const page = fixture.nativeElement as HTMLElement;
      const input = page.querySelector<HTMLTextAreaElement>('#source-text')!;
      const generate = Array.from(page.querySelectorAll<HTMLButtonElement>('#source button')).find(
        (button) => button.textContent?.includes('Generate requirements'),
      )!;
      const setText = (text: string) => {
        input.value = text;
        input.dispatchEvent(new Event('input'));
      };
      const submit = async () => {
        generate.click();
        await fixture.whenStable();
      };
      setText('Build a booking app');
      await submit();
      expect((fetchMock.mock.calls[0][1]?.body as FormData).get('generationId')).toBeNull();
      await submit();
      expect(page.textContent).toContain('Provider failed');
      expect(page.querySelector('#results')?.textContent).toContain('Feature: Booking');
      await submit();
      expect(page.textContent).toContain('Saving failed');
      await submit();
      for (const call of fetchMock.mock.calls.slice(1, 4)) {
        expect((call[1]?.body as FormData).get('generationId')).toBe('existing-id');
      }
      setText('Build a different app');
      await submit();
      expect((fetchMock.mock.calls[4][1]?.body as FormData).get('generationId')).toBeNull();
    } finally {
      fetchMock.mockRestore();
    }
  });

  it('starts a new draft after leaving Create Requirements', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(
        async () =>
          new Response(
            JSON.stringify({ summary: 'Requirements', saved: true, entry: { id: 'existing-id' } }),
          ),
      );
    try {
      for (let i = 0; i < 2; i++) {
        const fixture = TestBed.createComponent(HomePage);
        await fixture.whenStable();
        const page = fixture.nativeElement as HTMLElement;
        const input = page.querySelector<HTMLTextAreaElement>('#source-text')!;
        input.value = 'The same source';
        input.dispatchEvent(new Event('input'));
        Array.from(page.querySelectorAll<HTMLButtonElement>('#source button'))
          .find((button) => button.textContent?.includes('Generate requirements'))!
          .click();
        await fixture.whenStable();
        fixture.destroy();
      }
      for (const call of fetchMock.mock.calls)
        expect((call[1]?.body as FormData).get('generationId')).toBeNull();
    } finally {
      fetchMock.mockRestore();
    }
  });
  it('reuses a selected file draft and starts a new entry when the file is replaced', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(
        async () =>
          new Response(
            JSON.stringify({ summary: 'Requirements', saved: true, entry: { id: 'existing-id' } }),
          ),
      );
    try {
      const fixture = TestBed.createComponent(HomePage);
      await fixture.whenStable();
      const page = fixture.nativeElement as HTMLElement;
      const fileInput = page.querySelector<HTMLInputElement>('input[type="file"]')!;
      const choose = (file: File) => {
        Object.defineProperty(fileInput, 'files', { configurable: true, value: [file] });
        fileInput.dispatchEvent(new Event('change'));
      };
      const submit = async () => {
        Array.from(page.querySelectorAll<HTMLButtonElement>('#source button'))
          .find((button) => button.textContent?.includes('Generate requirements'))!
          .click();
        await fixture.whenStable();
      };
      choose(new File(['First source'], 'source.txt', { type: 'text/plain' }));
      await fixture.whenStable();
      await submit();
      await submit();
      expect((fetchMock.mock.calls[1][1]?.body as FormData).get('generationId')).toBe(
        'existing-id',
      );
      page.querySelector<HTMLButtonElement>('button[aria-label="Remove source.txt"]')!.click();
      choose(new File(['Replacement source'], 'source.txt', { type: 'text/plain' }));
      await fixture.whenStable();
      await submit();
      expect((fetchMock.mock.calls[2][1]?.body as FormData).get('generationId')).toBeNull();
    } finally {
      fetchMock.mockRestore();
    }
  });

  describe('similarity warning', () => {
    const match = { id: 'saved-1', title: 'Rooms', updatedAt: '2026-11-01T12:00:00Z', score: 0.8 };
    const reply = (body: unknown, status = 200) =>
      Promise.resolve(new Response(JSON.stringify(body), { status }));

    async function generateWithMatch(page: HomePage) {
      page['sourceText'].set('Build a booking app');
      await page['generateRequirements']();
    }

    it('holds a similar generation unsaved and saves it when the user keeps it', async () => {
      const page = TestBed.createComponent(HomePage).componentInstance;
      const fetchMock = vi
        .spyOn(globalThis, 'fetch')
        .mockImplementationOnce(() =>
          reply({ summary: 'Feature: Booking - Reserve rooms', saved: false, matches: [match] }),
        )
        .mockImplementationOnce(() =>
          reply({ saved: true, entry: { id: 'kept-1', updatedAt: '2026-11-02T12:00:00Z' } }, 201),
        );
      try {
        await generateWithMatch(page);
        expect(page['similarMatches']()).toEqual([match]);
        expect(page['saveError']()).toBe('');
        expect(page['editorEntryId']()).toBeNull();
        expect(page['generatedSummary']()).toContain('Booking');

        await page['keepNewGeneration']();
        const [url, init] = fetchMock.mock.calls[1];
        expect(String(url)).toMatch(/\/summary\/save$/);
        expect(JSON.parse(String(init?.body))).toEqual({
          summary: 'Feature: Booking - Reserve rooms',
          sourceName: 'Text description',
        });
        expect(page['similarMatches']()).toEqual([]);
        expect(page['editorEntryId']()).toBe('kept-1');
        expect(page['editStatus']()).toContain('new generation');
      } finally {
        fetchMock.mockRestore();
      }
    });

    it('offers Retry Save and keeps the warning when keeping fails', async () => {
      const page = TestBed.createComponent(HomePage).componentInstance;
      const fetchMock = vi
        .spyOn(globalThis, 'fetch')
        .mockImplementationOnce(() =>
          reply({ summary: 'Feature: Booking - Reserve rooms', saved: false, matches: [match] }),
        )
        .mockImplementationOnce(() => reply({ saved: false, saveError: 'Could not save' }, 201));
      try {
        await generateWithMatch(page);
        await page['keepNewGeneration']();
        expect(page['saveError']()).toBe('Could not save');
        expect(page['similarMatches']()).toEqual([match]);
        expect(page['editorEntryId']()).toBeNull();
      } finally {
        fetchMock.mockRestore();
      }
    });

    it('opens a match without losing the new generation, and reports one that cannot open', async () => {
      const page = TestBed.createComponent(HomePage).componentInstance;
      const showModal = vi.fn();
      const original = HTMLDialogElement.prototype.showModal;
      HTMLDialogElement.prototype.showModal = showModal;
      const detail = { ...match, sourceName: 'Text description', summary: 'Feature: Rooms - Book' };
      const fetchMock = vi
        .spyOn(globalThis, 'fetch')
        .mockImplementationOnce(() =>
          reply({ summary: 'Feature: Booking - Reserve rooms', saved: false, matches: [match] }),
        )
        .mockImplementationOnce(() => reply(detail))
        .mockImplementationOnce(() => reply({ message: 'Not found' }, 404));
      try {
        await generateWithMatch(page);
        await page['viewMatch']('saved-1');
        expect(String(fetchMock.mock.calls[1][0])).toMatch(/\/generation-history\/saved-1$/);
        expect(page['viewedMatch']()).toEqual(detail);
        expect(showModal).toHaveBeenCalled();

        await page['viewMatch']('missing');
        expect(page['matchError']()).toContain('could not be opened');
        expect(page['generatedSummary']()).toContain('Booking');
        expect(page['similarMatches']()).toEqual([match]);
      } finally {
        HTMLDialogElement.prototype.showModal = original;
        fetchMock.mockRestore();
      }
    });

    it('says when the generation was saved without a similarity check', async () => {
      const page = TestBed.createComponent(HomePage).componentInstance;
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() =>
        reply({
          summary: 'Feature: Booking - Reserve rooms',
          saved: true,
          entry: { id: 'saved-2' },
          matches: [],
          similarityChecked: false,
        }),
      );
      try {
        await generateWithMatch(page);
        expect(page['similarityNotice']()).toContain('check is unavailable');
        expect(page['similarMatches']()).toEqual([]);
      } finally {
        fetchMock.mockRestore();
      }
    });
  });
});
