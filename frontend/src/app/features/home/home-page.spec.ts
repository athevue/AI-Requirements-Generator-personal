import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { HomePage } from './home-page';

describe('HomePage', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });

  it('requires an explicit type, title, and nonblank description for added requirements', () => {
    const page = TestBed.createComponent(HomePage).componentInstance;
    page['generatedSummary'].set('Feature: Booking - Reserve rooms');
    page['startEditing']();
    page['addRequirement']();
    page['saveEdits']();
    expect(page['editError']()).toBe('Item 2: select a type.');
    page['updateDraft'](1, 'type', 'task');
    page['saveEdits']();
    expect(page['editError']()).toBe('Item 2: enter a title.');
    page['updateDraft'](1, 'title', 'Approve booking');
    page['updateDraft'](1, 'description', '   ');
    page['saveEdits']();
    expect(page['editError']()).toBe('Item 2: enter a description.');
    expect(page['draftRows']()).not.toBeNull();
    page['updateDraft'](1, 'description', ' Approve room reservations. ');
    page['saveEdits']();
    expect(page['draftRows']()).toBeNull();
    expect(page['requirementRows']()[1]).toMatchObject({
      type: 'task', title: 'Approve booking', description: 'Approve room reservations.',
    });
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

  it('displays generated estimates on entering edit mode and restores them on undo', async () => {
    const fixture = TestBed.createComponent(HomePage);
    const page = fixture.componentInstance;
    page['generatedSummary'].set(
      'Feature: Search - Find rooms | Priority: 2 | Effort: 8 | Business Value: 75 | Time Criticality: 50',
    );
    await fixture.whenStable();
    page['startEditing']();
    await fixture.whenStable();

    for (const [name, value] of Object.entries({
      Priority: '2', Effort: '8', 'Business Value': '75', 'Time Criticality': '50',
    })) {
      const select = (fixture.nativeElement as HTMLElement).querySelector<HTMLSelectElement>(
        `[id="edit-0-${name}"]`,
      )!;
      expect(select.value, name).toBe(value);
      select.value = '3';
      select.dispatchEvent(new Event('change'));
      await fixture.whenStable();
      page['undoEdit']();
      await fixture.whenStable();
      expect(select.value, name).toBe(value);
    }
  });

  it('keeps absent estimates unset and displays zero and custom generated estimates', async () => {
    const fixture = TestBed.createComponent(HomePage);
    const page = fixture.componentInstance;
    page['generatedSummary'].set([
      'Feature: Search - Find rooms | Effort: 34',
      'Task: Build search - Implement search | Remaining Work: 0',
    ].join('\n'));
    page['startEditing']();
    await fixture.whenStable();
    const control = (id: string) =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLSelectElement>(`[id="${id}"]`)!;
    expect(control('edit-0-Effort').value).toBe('34');
    expect(control('edit-1-Remaining Work').value).toBe('0');
    const priority = control('edit-0-Priority');
    expect(priority.value).toBe('');
    priority.value = '1';
    priority.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    page['undoEdit']();
    await fixture.whenStable();
    expect(priority.value).toBe('');
    expect(priority.selectedOptions[0]?.textContent).toBe('Not set');
  });

  it('undoes edits, estimates, additions, and deletions in reverse order', () => {
    const page = TestBed.createComponent(HomePage).componentInstance;
    page['generatedSummary'].set('Task: Original - Description');
    page['startEditing']();
    expect(page['canUndo']()).toBe(false);
    page['updateDraft'](0, 'title', 'Updated');
    page['updateMetric'](0, 'Priority', '1');
    page['addRequirement']();
    page['deleteRequirement'](0);
    page['undoEdit']();
    expect(page['draftRows']()).toHaveLength(2);
    expect(page['draftRows']()![0].metrics['Priority']).toBe('1');
    page['undoEdit']();
    expect(page['draftRows']()).toHaveLength(1);
    page['undoEdit']();
    expect(page['draftRows']()![0].metrics).toEqual({});
    page['undoEdit']();
    expect(page['draftRows']()![0].title).toBe('Original');
    expect(page['canUndo']()).toBe(false);
    page['updateDraft'](0, 'title', 'Saved');
    page['saveEdits']();
    page['startEditing']();
    expect(page['canUndo']()).toBe(false);
    expect(page['draftRows']()![0].title).toBe('Saved');
  });

  it('only asks to discard when the draft differs from the saved requirements', () => {
    const page = TestBed.createComponent(HomePage).componentInstance;
    const dialog = document.createElement('dialog');
    const showModal = vi.fn();
    dialog.showModal = showModal;
    page['generatedSummary'].set('Task: Original - Description');
    page['startEditing']();
    page['cancelEditing'](dialog);
    expect(showModal).not.toHaveBeenCalled();
    expect(page['draftRows']()).toBeNull();

    page['startEditing']();
    page['updateDraft'](0, 'title', 'Changed');
    page['cancelEditing'](dialog);
    expect(showModal).toHaveBeenCalledOnce();
    expect(page['draftRows']()![0].title).toBe('Changed');
    page['undoEdit']();
    page['cancelEditing'](dialog);
    expect(showModal).toHaveBeenCalledOnce();
    expect(page['draftRows']()).toBeNull();

    page['startEditing']();
    page['deleteRequirement'](0);
    page['cancelEditing'](dialog);
    expect(showModal).toHaveBeenCalledTimes(2);
    page['discardEdits']();
    expect(page['draftRows']()).toBeNull();
    expect(page['requirementRows']()[0].title).toBe('Original');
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
    expect(page.textContent).not.toContain('Export to Azure DevOps CSV');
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
      expect(results.textContent).toContain('Export to Azure DevOps CSV');
      expect(results.textContent).not.toContain('Room booking draft');
      expect(results.textContent).not.toContain('Title and time saved to Dashboard.');
    } finally {
      fetchMock.mockRestore();
    }
  });
});
