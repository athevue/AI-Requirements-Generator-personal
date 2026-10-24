import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { DashboardPage } from './dashboard-page';
import { GenerationHistoryApi } from '../../core/services/generation-history-api';

describe('Dashboard history', () => {
  const list = vi.fn();
  const get = vi.fn();
  beforeEach(() => {
    vi.resetAllMocks();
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
    const exportButton = page.querySelector<HTMLButtonElement>('tbody button')!;
    expect(exportButton.textContent?.trim()).toBe('Unavailable');
    expect(exportButton.disabled).toBe(true);
    expect(exportButton.title).toContain('does not include requirements');
    expect(page.querySelector('tbody a')).toBeNull();
    expect(page.textContent).not.toContain('No generations to display.');
  });
  it('shows the original document filename as the source', async () => {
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
      const exportButton = page.querySelector<HTMLButtonElement>('tbody button')!;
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
});
