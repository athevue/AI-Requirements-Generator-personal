import { Component, input, output } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { DashboardPage } from './dashboard-page';
import { GenerationHistoryApi, HistoryDetail } from '../../core/services/generation-history-api';
import { RequirementEditor } from '../../shared/components/requirement-editor/requirement-editor';

@Component({
  selector: 'app-requirement-editor',
  template: '<div data-editor [attr.data-edit-mode]="startInEditMode()">{{ summary() }}</div>',
})
class EditorStub {
  readonly startInEditMode = input(false);
  readonly cancelToView = input(false);
  readonly summary = input.required<string>();
  readonly generationId = input<string | null>(null);
  readonly sourceName = input('Text description');
  readonly title = input('Generated requirements');
  readonly updatedAt = input<string | null>(null);
  readonly saved = output<HistoryDetail>();
  readonly closed = output<void>();
}

describe('Dashboard history', () => {
  const list = vi.fn();
  const get = vi.fn();
  const entry = {
    id: 'generation-1',
    title: 'Room booking',
    sourceName: 'Meeting.docx',
    updatedAt: '2026-10-17T18:30:00Z',
    hasSummary: true,
  };
  beforeEach(() => {
    list.mockReset().mockReturnValue(of({ items: [entry], page: 1, hasMore: false }));
    get.mockReset().mockReturnValue(of({ ...entry, summary: null }));
    TestBed.configureTestingModule({
      providers: [{ provide: GenerationHistoryApi, useValue: { list, get } }],
    });
    TestBed.overrideComponent(DashboardPage, {
      remove: { imports: [RequirementEditor] },
      add: { imports: [EditorStub] },
    });
  });
  async function setup() {
    const fixture = TestBed.createComponent(DashboardPage);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const dialog = element.querySelector<HTMLDialogElement>(
      'dialog[aria-labelledby="generation-dialog-title"]',
    )!;
    const showModal = vi.fn();
    const close = vi.fn(() => dialog.dispatchEvent(new Event('close')));
    Object.defineProperties(dialog, { showModal: { value: showModal }, close: { value: close } });
    return { fixture, element, dialog, showModal, close, page: fixture.componentInstance };
  }

  it('shows metadata and explains legacy generations without opening an empty editor', async () => {
    list.mockReturnValue(of({ items: [{ ...entry, hasSummary: false }], page: 1, hasMore: false }));
    const { fixture, element, dialog, showModal } = await setup();
    expect(element.textContent).toContain('Meeting.docx');
    expect(
      element.querySelector<HTMLButtonElement>('button[aria-label^="Export "]')!.disabled,
    ).toBe(true);
    element.querySelector<HTMLButtonElement>('button[aria-label^="View "]')!.click();
    await fixture.whenStable();
    expect(showModal).toHaveBeenCalledOnce();
    expect(dialog.textContent).toContain(
      'Requirements text was not saved for this older generation.',
    );
    expect(element.querySelector('[data-editor]')).toBeNull();
  });
  it('replaces the loading dialog with the shared editor after fetching owned content', async () => {
    const summary = JSON.stringify({
      format: 'requirements-v1',
      rows: [
        {
          type: 'feature',
          label: 'Feature',
          title: 'Search',
          description: 'Find rooms',
          metrics: {},
        },
      ],
    });
    get.mockReturnValue(of({ ...entry, summary }));
    const { fixture, element, close, page } = await setup();
    element.querySelector<HTMLButtonElement>('button[aria-label^="View "]')!.click();
    await fixture.whenStable();
    expect(get).toHaveBeenCalledWith(entry.id);
    expect(close).toHaveBeenCalledOnce();
    expect(page['editing']()).toBe(true);
    expect(element.querySelector('[data-editor]')?.textContent).toBe(summary);
    expect(element.querySelector('[data-editor]')?.getAttribute('data-edit-mode')).toBe('false');
    expect(element.querySelector('button[aria-label^="Delete "]')).toBeNull();
    expect(page['requirementRows']()[0].title).toBe('Search');
  });
  it('cancels pending detail requests when their loading dialog closes', async () => {
    const pending = new Subject<HistoryDetail>();
    get.mockReturnValue(pending);
    const { fixture, element, dialog, page } = await setup();
    element.querySelector<HTMLButtonElement>('button[aria-label^="View "]')!.click();
    await fixture.whenStable();
    expect(dialog.textContent).toContain('Loading saved requirements');
    dialog.dispatchEvent(new Event('close'));
    pending.next({ ...entry, summary: 'Feature: Late - Ignore this' });
    await fixture.whenStable();
    expect(page['editing']()).toBe(false);
    expect(page['savedSummary']()).toBeNull();
  });
  it('keeps a retryable detail error and opens the editor on retry', async () => {
    get
      .mockReturnValueOnce(throwError(() => new Error('Offline')))
      .mockReturnValueOnce(of({ ...entry, summary: 'Feature: Search - Find rooms' }));
    const { fixture, element, dialog } = await setup();
    element.querySelector<HTMLButtonElement>('button[aria-label^="View "]')!.click();
    await fixture.whenStable();
    expect(dialog.querySelector('[role="alert"]')?.textContent).toContain(
      'Unable to load saved requirements',
    );
    dialog.querySelector<HTMLButtonElement>('section button')!.click();
    await fixture.whenStable();
    expect(element.querySelector('[data-editor]')).not.toBeNull();
  });
  it('applies a saved response and refreshes the history timestamp', async () => {
    const { page } = await setup();
    const updated = {
      ...entry,
      updatedAt: '2026-10-27T12:00:00Z',
      summary: 'Feature: Updated - Revised requirements',
    };
    list.mockReturnValue(
      of({ items: [{ ...updated, hasSummary: true }], page: 1, hasMore: false }),
    );
    page['editorSaved'](updated);
    expect(page['savedSummary']()).toBe(updated.summary);
    expect(page['entries']()[0].updatedAt).toBe(updated.updatedAt);
    expect(page['editStatus']()).toContain('saved');
    expect(list).toHaveBeenCalledTimes(2);
  });
  it('shows a retryable list failure instead of an empty state', async () => {
    list
      .mockReturnValueOnce(throwError(() => new Error('Offline')))
      .mockReturnValueOnce(of({ items: [], page: 1, hasMore: false }));
    const { fixture, element } = await setup();
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('Unable to load');
    element.querySelector<HTMLButtonElement>('td button')!.click();
    await fixture.whenStable();
    expect(element.textContent).toContain('No generations to display.');
  });
  it('exports the latest structured summary from the database', async () => {
    get.mockReturnValue(
      of({
        ...entry,
        summary: JSON.stringify({
          format: 'requirements-v1',
          rows: [
            {
              type: 'task',
              label: 'Task',
              title: 'Saved edit',
              description: 'Line one\nLine two',
              metrics: { Priority: '1' },
            },
          ],
        }),
      }),
    );
    const create = vi.fn((_blob: Blob) => 'blob:test');
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    vi.stubGlobal('URL', { ...URL, createObjectURL: create, revokeObjectURL: vi.fn() });
    try {
      const { fixture, element } = await setup();
      element.querySelector<HTMLButtonElement>('button[aria-label^="Export "]')!.click();
      await fixture.whenStable();
      const blob = create.mock.calls[0][0] as Blob;
      expect(await blob.text()).toContain('"Saved edit","Line one\nLine two","1"');
      expect(click).toHaveBeenCalledOnce();
    } finally {
      click.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});
