import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { DashboardPage } from './dashboard-page';
import { GenerationHistoryApi } from '../../core/services/generation-history-api';

describe('Dashboard history', () => {
  const list = vi.fn();
  beforeEach(() => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      providers: [{ provide: GenerationHistoryApi, useValue: { list } }],
    });
  });
  it('renders saved metadata with a text source label and disabled Export', async () => {
    list.mockReturnValue(
      of({
        items: [
          {
            id: '1',
            title: 'Room booking',
            updatedAt: '2026-10-17T18:30:00Z',
            sourceName: 'Description',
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
    expect(exportButton.textContent?.trim()).toBe('Export');
    expect(exportButton.disabled).toBe(true);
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
