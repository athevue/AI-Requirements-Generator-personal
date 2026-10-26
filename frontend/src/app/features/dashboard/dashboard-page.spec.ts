import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { DashboardPage } from './dashboard-page';
import { GenerationHistoryApi } from '../../core/services/generation-history-api';

describe('Dashboard history', () => {
  const list = vi.fn();
  const get = vi.fn();
  const entry = {
    id: '1',
    title: 'Room booking',
    updatedAt: '2026-10-17T18:30:00Z',
    sourceName: 'Description',
  };
  const open = async () => {
    const fixture = TestBed.createComponent(DashboardPage);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    const dialog = page.querySelector('dialog')!;
    Object.defineProperty(dialog, 'showModal', { value: vi.fn() });
    page.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!.click();
    await fixture.whenStable();
    return { fixture, page, dialog };
  };
  beforeEach(() => {
    vi.resetAllMocks();
    get.mockReturnValue(of({ ...entry, summary: null }));
    TestBed.configureTestingModule({
      providers: [{ provide: GenerationHistoryApi, useValue: { list, get } }],
    });
  });
  it('renders saved metadata and disables export for legacy entries', async () => {
    list.mockReturnValue(
      of({
        items: [
          {
            id: '1',
            title: 'Room booking',
            updatedAt: '2026-10-17T18:30:00Z',
            sourceName: 'Description',
            hasSummary: false,
          },
        ],
        page: 1,
        hasMore: false,
      }),
    );
    const fixture = TestBed.createComponent(DashboardPage);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.textContent).toContain('Room booking');
    expect(page.querySelector('time')?.getAttribute('datetime')).toBe('2026-10-17T18:30:00Z');
    expect(page.textContent).toContain('Text description');
    const exportButton = page.querySelector<HTMLButtonElement>('tbody button[disabled]')!;
    expect(exportButton.getAttribute('aria-label')).toBe('Export Room booking');
    expect(page.querySelector('tbody td:first-child button')).toBeNull();
    expect(page.querySelector('th:last-child')?.textContent?.trim()).toBe('Actions');
    expect(exportButton.disabled).toBe(true);
    expect(exportButton.title).toContain('does not include requirements');
    expect(page.querySelector('tbody a')).toBeNull();
    const editButton = page.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!;
    expect(editButton.getAttribute('aria-label')).toBe('Edit Room booking');
    const dialog = page.querySelector('dialog')!;
    // The unit-test DOM has no native dialog implementation; browser tests cover it.
    const showModal = vi.fn();
    Object.defineProperty(dialog, 'showModal', { value: showModal });
    editButton.click();
    await fixture.whenStable();
    expect(showModal).toHaveBeenCalledOnce();
    expect(dialog.querySelector('h2')?.textContent).toContain('Room booking');
    expect(dialog.textContent).toContain('Last updated:');
    expect(dialog.querySelector('#generation-sources-heading')?.textContent).toBe('Sources');
    expect(
      dialog.querySelector('section[aria-labelledby="generation-sources-heading"]')?.textContent,
    ).toContain('Text description');
    expect(dialog.querySelector('time')?.getAttribute('datetime')).toBe('2026-10-17T18:30:00Z');
    expect(dialog.querySelector('time')?.textContent?.trim()).toBe(
      page.querySelector('tbody time')?.textContent?.trim(),
    );
    expect(page.textContent).not.toContain('No generations to display.');
  });
  it('shows the original document filename as the source', async () => {
    get.mockReturnValue(
      of({ ...entry, id: '2', sourceName: 'Meeting room requirements.docx', summary: null }),
    );
    list.mockReturnValue(
      of({
        items: [
          {
            id: '2',
            title: 'Room booking',
            updatedAt: '2026-10-17T18:30:00Z',
            sourceName: 'Meeting room requirements.docx',
            hasSummary: false,
          },
        ],
        page: 1,
        hasMore: false,
      }),
    );
    const fixture = TestBed.createComponent(DashboardPage);
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Meeting room requirements.docx',
    );
    const page = fixture.nativeElement as HTMLElement;
    const dialog = page.querySelector('dialog')!;
    Object.defineProperty(dialog, 'showModal', { value: vi.fn() });
    page.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!.click();
    await fixture.whenStable();
    expect(
      dialog.querySelector('section[aria-labelledby="generation-sources-heading"]')?.textContent,
    ).toContain('Meeting room requirements.docx');
    expect(
      dialog.querySelector('section[aria-labelledby="generation-sources-heading"] a'),
    ).toBeNull();
  });
  it('loads and downloads the same CSV from a saved summary', async () => {
    list.mockReturnValue(
      of({
        items: [
          {
            id: '3',
            title: 'Room booking',
            updatedAt: '2026-10-17T18:30:00Z',
            sourceName: 'Description',
            hasSummary: true,
          },
        ],
        page: 1,
        hasMore: false,
      }),
    );
    get.mockReturnValue(
      of({ summary: '- Feature: Room Search - Find available rooms | Priority: 1' }),
    );
    const createObjectUrl = vi.fn(() => 'blob:test');
    const revokeObjectUrl = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: createObjectUrl,
      revokeObjectURL: revokeObjectUrl,
    });
    try {
      const fixture = TestBed.createComponent(DashboardPage);
      await fixture.whenStable();
      const page = fixture.nativeElement as HTMLElement;
      const exportButton = page.querySelector<HTMLButtonElement>(
        'tbody button[aria-label^="Export "]',
      )!;
      expect(exportButton.disabled).toBe(false);
      exportButton.click();
      await fixture.whenStable();
      expect(get).toHaveBeenCalledWith('3');
      expect(createObjectUrl).toHaveBeenCalledOnce();
      expect(click).toHaveBeenCalledOnce();
      expect(revokeObjectUrl).toHaveBeenCalledWith('blob:test');
      expect(page.querySelector('[role="alert"]')).toBeNull();
    } finally {
      click.mockRestore();
      vi.unstubAllGlobals();
    }
  });
  it('shows a recoverable error instead of an empty history', async () => {
    list
      .mockReturnValueOnce(throwError(() => new Error('Offline')))
      .mockReturnValueOnce(of({ items: [], page: 1, hasMore: false }));
    const fixture = TestBed.createComponent(DashboardPage);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('Unable to load');
    expect(page.textContent).not.toContain('No generations to display.');
    (page.querySelector('td button') as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(page.textContent).toContain('No generations to display.');
  });
  it('loads saved text as plain text and refreshes the modal metadata', async () => {
    list.mockReturnValue(of({ items: [entry], page: 1, hasMore: false }));
    get.mockReturnValue(
      of({
        ...entry,
        title: 'Updated title',
        summary: '- Feature: Search\n<script>source text</script>',
      }),
    );
    const { dialog } = await open();
    expect(get).toHaveBeenCalledWith(entry.id);
    expect(dialog.querySelector('h2')?.textContent).toContain('Updated title');
    expect(dialog.querySelector('[aria-label="Saved requirement content"]')?.textContent).toContain(
      '<script>source text</script>',
    );
    expect(dialog.querySelector('script')).toBeNull();
  });
  it('formats saved features, hierarchy and estimates like Create Requirements without editing controls', async () => {
    list.mockReturnValue(of({ items: [entry], page: 1, hasMore: false }));
    get.mockReturnValue(
      of({
        ...entry,
        summary: [
          '- Feature: Search - Find rooms | Priority: 2 | Effort: 5',
          '- Backlog Item: Filter - Select capacity | Business Value: 80',
          '- Task: Build filters - Add controls | Remaining Work: 4',
        ].join('\n'),
      }),
    );
    const { dialog } = await open();
    const content = dialog.querySelector('[aria-label="Saved requirement content"]')!;
    expect(content.querySelector('h3')?.textContent).toBe('Feature: Search');
    expect(content.textContent).toContain('Find rooms');
    expect(content.textContent).toContain('Priority: 2 · Effort: 5');
    expect(content.querySelector('.ml-4 strong')?.textContent).toBe('Backlog item: Filter');
    expect(content.querySelector('.ml-8 strong')?.textContent).toBe('Task: Build filters');
    expect(content.textContent).not.toContain('|');
    expect(dialog.querySelector('input, textarea, select')).toBeNull();
    expect(
      Array.from(dialog.querySelectorAll('button')).find(
        (button) => button.textContent?.trim() === 'Save',
      )?.disabled,
    ).toBe(true);
  });
  it('shows loading, cancels on close, and does not display stale responses', async () => {
    list.mockReturnValue(of({ items: [entry], page: 1, hasMore: false }));
    const response = new Subject<typeof entry & { summary: string }>();
    get.mockReturnValue(response);
    const { fixture, dialog } = await open();
    expect(dialog.querySelector('[role="status"]')?.textContent).toContain('Loading');
    dialog.dispatchEvent(new Event('close'));
    response.next({ ...entry, summary: 'Late response' });
    await fixture.whenStable();
    expect(dialog.textContent).not.toContain('Late response');
  });
  it('distinguishes detail errors from legacy content and permits retry', async () => {
    list.mockReturnValue(of({ items: [entry], page: 1, hasMore: false }));
    get
      .mockReturnValueOnce(throwError(() => new Error('Offline')))
      .mockReturnValueOnce(of({ ...entry, summary: 'Saved requirements' }));
    const { fixture, dialog } = await open();
    expect(dialog.querySelector('[role="alert"]')?.textContent).toContain(
      'Unable to load saved requirements',
    );
    expect(dialog.textContent).not.toContain('older generation');
    dialog.querySelector<HTMLButtonElement>('section button')!.click();
    await fixture.whenStable();
    expect(dialog.textContent).toContain('Saved requirements');
    expect(dialog.querySelector('[role="alert"]')).toBeNull();
  });
  it('explains that older entries have no saved requirements', async () => {
    list.mockReturnValue(of({ items: [entry], page: 1, hasMore: false }));
    const { dialog } = await open();
    expect(dialog.textContent).toContain(
      'Requirements text was not saved for this older generation.',
    );
    expect(dialog.querySelector('[role="alert"]')).toBeNull();
  });
});
