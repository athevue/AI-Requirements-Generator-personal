import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject, of, throwError } from 'rxjs';
import { GenerationHistoryApi, HistoryDetail } from '../../../core/services/generation-history-api';
import { RequirementEditor } from './requirement-editor';
import { RequirementEditorController } from './requirement-editor-controller';

describe('Reusable requirement editor modal', () => {
  const save = vi.fn();
  const summary = '- Feature: Search - Find rooms | Priority: 1 | Effort: 5';
  const detail: HistoryDetail = {
    id: 'saved-id',
    title: 'Search edited',
    sourceName: 'Transcript.docx',
    updatedAt: '2026-10-27T14:00:00Z',
    summary,
  };
  const button = (page: HTMLElement, name: string) =>
    Array.from(page.querySelectorAll<HTMLButtonElement>('button')).find(
      (item) => item.textContent?.trim() === name || item.getAttribute('aria-label') === name,
    )!;
  const open = async (id: string | null = 'existing-id', startInEditMode = true, source = summary) => {
    const fixture = TestBed.createComponent(RequirementEditor);
    fixture.componentRef.setInput('summary', source);
    fixture.componentRef.setInput('startInEditMode', startInEditMode);
    fixture.componentRef.setInput('generationId', id);
    fixture.componentRef.setInput('sourceName', 'Transcript.docx');
    await fixture.whenStable();
    return {
      fixture,
      page: fixture.nativeElement as HTMLElement,
      controller: fixture.debugElement.injector.get(RequirementEditorController),
    };
  };

  beforeEach(() => {
    vi.resetAllMocks();
    save.mockReturnValue(of(detail));
    TestBed.configureTestingModule({
      providers: [{ provide: GenerationHistoryApi, useValue: { save } }],
    });
  });

  for (const initialEditMode of [true, false]) {
    it(`collapses multiple requirements when entering edit mode (initial: ${initialEditMode})`, async () => {
      const { fixture, page, controller } = await open(
        'existing-id', initialEditMode,
        `${summary}\n- Feature: Booking - Reserve a room`,
      );
      if (!initialEditMode) {
        button(page, 'Edit requirements').click();
        await fixture.whenStable();
      }
      expect(page.querySelectorAll('button[aria-expanded="false"]').length).toBe(2);
      expect(page.querySelector('input, textarea')).toBeNull();
      expect(page.querySelector('[data-requirement-list]')?.textContent).toContain('Find rooms');
      expect(page.querySelector('[data-requirement-list]')?.textContent).toContain('Priority: 1');
      expect(page.querySelector('[data-requirement-list]')?.textContent).toContain('Effort: 5');
      button(page, 'Edit Feature: Booking').click();
      await fixture.whenStable();
      expect(page.querySelector<HTMLInputElement>('input[aria-label="Title"]')?.value).toBe('Booking');
      controller.add();
      await fixture.whenStable();
      expect(controller.selected()?.isNew).toBe(true);
      expect(page.querySelector('input[aria-label="Title"]')).not.toBeNull();
      fixture.componentRef.setInput('cancelToView', true);
      button(page, 'Cancel').click();
      await fixture.whenStable();
      button(page, 'Discard changes').click();
      await fixture.whenStable();
      button(page, 'Edit requirements').click();
      await fixture.whenStable();
      expect(page.querySelector('button[aria-expanded="true"]')).toBeNull();
    });
  }

  it('keeps the two-column Dashboard modal layout and displays generated values', async () => {
    const { page } = await open();
    expect(page.querySelector('dialog[aria-label="Edit requirements"]')?.hasAttribute('open')).toBe(
      true,
    );
    expect(page.querySelector('[data-selected="true"]')).not.toBeNull();
    expect(page.querySelector('aside[aria-label="Generation details"]')).not.toBeNull();
    expect(page.querySelector('footer')?.textContent).toContain('Save');
    expect(page.querySelector<HTMLInputElement>('input[aria-label="Title"]')?.value).toBe('Search');
    expect(page.querySelector<HTMLSelectElement>('select[aria-label="Priority"]')?.value).toBe('1');
    expect(page.querySelector<HTMLSelectElement>('select[aria-label="Effort"]')?.value).toBe('5');
    expect(
      page.querySelector<HTMLSelectElement>('select[aria-label="Time Criticality"]')?.value,
    ).toBe('');
    expect(page.textContent).toContain('Transcript.docx');
    expect(button(page, 'Save changes').disabled).toBe(true);
  });

  it('opens with readable text and enters edit mode only on request', async () => {
    const { fixture, page, controller } = await open('existing-id', false);
    expect(page.querySelector('dialog[aria-label="Generated requirements"]')).not.toBeNull();
    expect(page.querySelector('[aria-label="Requirement content"]')?.textContent).toContain(
      'Find rooms',
    );
    expect(page.querySelector('input, textarea, [draggable="true"]')).toBeNull();
    expect(controller.dirty()).toBe(false);
    button(page, 'Edit requirements').click();
    await fixture.whenStable();
    expect(page.querySelector('input[aria-label="Title"]')).not.toBeNull();
    controller.updateField('title', 'Updated draft');
    await fixture.whenStable();
    button(page, 'Close generation').click();
    await fixture.whenStable();
    expect(page.querySelector('[role="alertdialog"][open]')?.getAttribute('aria-label')).toBe(
      'Discard changes?',
    );
    button(page, 'Keep editing').click();
    await fixture.whenStable();
    expect(page.querySelector<HTMLInputElement>('input[aria-label="Title"]')?.value).toBe(
      'Updated draft',
    );
  });

  it('binds editing fields and saves the current draft to the selected database entry', async () => {
    const { fixture, page, controller } = await open();
    const saved = vi.fn();
    const closed = vi.fn();
    fixture.componentInstance.saved.subscribe(saved);
    fixture.componentInstance.closed.subscribe(closed);
    const title = page.querySelector<HTMLInputElement>('input[aria-label="Title"]')!;
    title.value = 'Search edited';
    title.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    button(page, 'Save changes').click();
    await fixture.whenStable();
    expect(save).toHaveBeenCalledWith(
      'existing-id',
      [
        {
          type: 'feature',
          label: 'Feature',
          title: 'Search edited',
          description: 'Find rooms',
          metrics: { Priority: '1', Effort: '5' },
        },
      ],
      'Transcript.docx',
    );
    expect(saved).toHaveBeenCalledWith(detail);
    expect(closed).not.toHaveBeenCalled();
    expect(page.querySelector('dialog[aria-label="Generated requirements"][open]')).not.toBeNull();
    expect(page.querySelector('[aria-label="Requirement content"]')?.textContent).toContain(
      'Find rooms',
    );
    expect(controller.dirty()).toBe(false);
    button(page, 'Edit requirements').click();
    await fixture.whenStable();
    expect(button(page, 'Save changes').disabled).toBe(true);
    button(page, 'Close generation').click();
    expect(closed).toHaveBeenCalledOnce();
  });

  it('moves a dragged requirement at the indicated edge and supports Undo', async () => {
    const { fixture, page, controller } = await open();
    controller.load('- Feature: First - Details\n- Feature: Second - Details');
    await fixture.whenStable();
    const handles = page.querySelectorAll<HTMLButtonElement>('button[draggable="true"]');
    const transfer = { effectAllowed: '', dropEffect: '', setData: vi.fn() };
    const dispatch = (element: Element, type: string, clientY = 0) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperties(event, {
        dataTransfer: { value: transfer },
        clientY: { value: clientY },
      });
      element.dispatchEvent(event);
      return event;
    };
    dispatch(handles[1], 'dragstart');
    const header = handles[0].parentElement!;
    vi.spyOn(header, 'getBoundingClientRect').mockReturnValue({ top: 0, height: 100 } as DOMRect);
    expect(dispatch(header, 'dragover', 5).defaultPrevented).toBe(true);
    await fixture.whenStable();
    expect(header.textContent).toContain('Place before');
    dispatch(header, 'drop', 5);
    await fixture.whenStable();
    expect(controller.rowsForSave().map((row) => row.title)).toEqual(['Second', 'First']);
    expect(button(page, 'Save changes').disabled).toBe(false);
    button(page, 'Undo').click();
    await fixture.whenStable();
    expect(controller.rowsForSave().map((row) => row.title)).toEqual(['First', 'Second']);
  });

  it('scrolls continuously at either edge during dragging and stops in the middle or on drag end', async () => {
    const { page, fixture } = await open();
    const handle = page.querySelector<HTMLButtonElement>('button[draggable="true"]')!;
    const viewport = page.querySelector<HTMLElement>('[data-requirement-list]')!;
    vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue({
      top: 100,
      bottom: 500,
      height: 400,
    } as DOMRect);
    const dispatch = (element: Element, type: string, clientY = 0) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperties(event, {
        dataTransfer: { value: { setData: vi.fn() } },
        clientY: { value: clientY },
      });
      element.dispatchEvent(event);
    };
    vi.useFakeTimers();
    try {
      dispatch(handle, 'dragstart');
      dispatch(viewport, 'dragover', 490);
      vi.advanceTimersByTime(64);
      expect(viewport.scrollTop).toBeGreaterThan(0);
      const down = viewport.scrollTop;
      vi.advanceTimersByTime(64);
      expect(viewport.scrollTop).toBeGreaterThan(down);
      dispatch(viewport, 'dragover', 300);
      const stopped = viewport.scrollTop;
      vi.advanceTimersByTime(64);
      expect(viewport.scrollTop).toBe(stopped);
      dispatch(viewport, 'dragover', 110);
      vi.advanceTimersByTime(64);
      expect(viewport.scrollTop).toBeLessThan(stopped);
      dispatch(handle, 'dragend');
      const ended = viewport.scrollTop;
      vi.advanceTimersByTime(64);
      expect(viewport.scrollTop).toBe(ended);
      dispatch(handle, 'dragstart');
      dispatch(viewport, 'dragover', 490);
      fixture.destroy();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('creates a saved entry for an unsaved generation', async () => {
    const { fixture, page, controller } = await open(null);
    controller.updateField('title', 'Edited unsaved generation');
    await fixture.whenStable();
    button(page, 'Save changes').click();
    expect(save.mock.calls[0][0]).toBeNull();
    await fixture.whenStable();
    button(page, 'Edit requirements').click();
    await fixture.whenStable();
    controller.updateField('title', 'Second edit');
    await fixture.whenStable();
    button(page, 'Save changes').click();
    expect(save.mock.calls[1][0]).toBe(detail.id);
  });

  it('requires confirmation for Cancel and Escape when the draft has changes', async () => {
    const { fixture, page, controller } = await open();
    const closed = vi.fn();
    fixture.componentInstance.closed.subscribe(closed);
    controller.updateField('title', 'Changed');
    await fixture.whenStable();
    button(page, 'Cancel').click();
    await fixture.whenStable();
    expect(page.querySelector('[role="alertdialog"][open]')?.getAttribute('aria-label')).toBe(
      'Discard changes?',
    );
    button(page, 'Keep editing').click();
    await fixture.whenStable();
    expect(closed).not.toHaveBeenCalled();
    const escape = new Event('cancel', { cancelable: true });
    page.querySelector('dialog')!.dispatchEvent(escape);
    await fixture.whenStable();
    expect(escape.defaultPrevented).toBe(true);
    button(page, 'Discard changes').click();
    expect(closed).toHaveBeenCalledOnce();
    expect(save).not.toHaveBeenCalled();
  });

  it('returns dashboard Cancel to view mode and discards edits only after confirmation', async () => {
    const { fixture, page, controller } = await open('existing-id', false);
    fixture.componentRef.setInput('cancelToView', true);
    const closed = vi.fn();
    fixture.componentInstance.closed.subscribe(closed);
    button(page, 'Edit requirements').click();
    await fixture.whenStable();
    button(page, 'Cancel').click();
    await fixture.whenStable();
    expect(page.querySelector('dialog[aria-label="Generated requirements"][open]')).not.toBeNull();
    button(page, 'Edit requirements').click();
    await fixture.whenStable();
    controller.updateField('title', 'Discard this draft');
    button(page, 'Cancel').click();
    await fixture.whenStable();
    expect(page.querySelector('[role="alertdialog"][open]')).not.toBeNull();
    button(page, 'Keep editing').click();
    await fixture.whenStable();
    expect(controller.selected()?.row.title).toBe('Discard this draft');
    button(page, 'Cancel').click();
    await fixture.whenStable();
    button(page, 'Discard changes').click();
    await fixture.whenStable();
    expect(page.querySelector('dialog[aria-label="Generated requirements"][open]')).not.toBeNull();
    expect(controller.rowsForSave()[0].title).toBe('Search');
    expect(controller.dirty()).toBe(false);
    expect(page.querySelector('input, textarea, [draggable="true"]')).toBeNull();
    expect(closed).not.toHaveBeenCalled();
  });

  it('still closes Create when Cancel is clicked without changes', async () => {
    const { fixture, page } = await open();
    const closed = vi.fn();
    fixture.componentInstance.closed.subscribe(closed);
    button(page, 'Cancel').click();
    expect(closed).toHaveBeenCalledOnce();
  });

  it('ignores carried-over opening clicks and closes only for clicks starting on the backdrop', async () => {
    const { fixture, page } = await open('existing-id', false);
    const closed = vi.fn();
    fixture.componentInstance.closed.subscribe(closed);
    const dialog = page.querySelector<HTMLDialogElement>('dialog')!;
    vi.spyOn(dialog, 'getBoundingClientRect').mockReturnValue({
      left: 50,
      right: 400,
      top: 50,
      bottom: 400,
    } as DOMRect);
    dialog.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 10, clientY: 10 }));
    expect(closed).not.toHaveBeenCalled();
    dialog.dispatchEvent(
      new MouseEvent('pointerdown', { bubbles: true, clientX: 100, clientY: 100 }),
    );
    dialog.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 10, clientY: 10 }));
    expect(closed).not.toHaveBeenCalled();
    dialog.dispatchEvent(
      new MouseEvent('pointerdown', { bubbles: true, clientX: 10, clientY: 10 }),
    );
    dialog.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 10, clientY: 10 }));
    expect(closed).toHaveBeenCalledOnce();
  });

  it('confirms deletion and lets Undo restore the deleted requirement', async () => {
    const { fixture, page, controller } = await open();
    button(page, 'Delete requirement').click();
    await fixture.whenStable();
    expect(page.querySelector('[role="alertdialog"][open]')?.getAttribute('aria-label')).toBe(
      'Delete requirement',
    );
    expect(controller.items()).toHaveLength(1);
    button(page.querySelector('[role="alertdialog"]') as HTMLElement, 'Delete').click();
    await fixture.whenStable();
    expect(controller.items()).toHaveLength(0);
    button(page, 'Undo').click();
    await fixture.whenStable();
    expect(controller.items()).toHaveLength(1);
    expect(controller.dirty()).toBe(false);
  });

  it('blocks edits and closing while saving, then retains the draft for retry after failure', async () => {
    const response = new Subject<HistoryDetail>();
    save.mockReturnValueOnce(response).mockReturnValueOnce(of(detail));
    const { fixture, page, controller } = await open();
    const closed = vi.fn();
    fixture.componentInstance.closed.subscribe(closed);
    controller.updateField('title', 'Changed');
    await fixture.whenStable();
    button(page, 'Save changes').click();
    await fixture.whenStable();
    expect(button(page, 'Cancel').disabled).toBe(true);
    expect(page.querySelector('fieldset')?.disabled).toBe(true);
    page.querySelector('dialog')!.dispatchEvent(new Event('cancel', { cancelable: true }));
    await fixture.whenStable();
    expect(closed).not.toHaveBeenCalled();
    response.error(new HttpErrorResponse({ status: 500 }));
    await fixture.whenStable();
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('Your draft is still here');
    expect(controller.selected()?.row.title).toBe('Changed');
    expect(button(page, 'Save changes').disabled).toBe(false);
    button(page, 'Save changes').click();
    await fixture.whenStable();
    expect(save).toHaveBeenCalledTimes(2);
    expect(closed).not.toHaveBeenCalled();
    expect(page.querySelector('dialog[aria-label="Generated requirements"][open]')).not.toBeNull();
  });

  it('explains session expiry without throwing away the current draft', async () => {
    save.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 401 })));
    const { fixture, page, controller } = await open();
    controller.updateField('title', 'Keep this draft');
    await fixture.whenStable();
    button(page, 'Save changes').click();
    await fixture.whenStable();
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('Your session has expired');
    expect(controller.selected()?.row.title).toBe('Keep this draft');
  });

  it('marks the moved requirement at its destination', async () => {
    const { fixture, page, controller } = await open();
    const parentId = controller.items()[0].id;
    controller.add();
    controller.updateField('type', 'backlog item');
    controller.updateField('title', 'Availability');
    controller.updateField('description', 'Show availability');
    const movedId = controller.selectedId();
    await fixture.whenStable();
    controller.moveTo(parentId);
    await fixture.whenStable();
    const moved = page.querySelector(`[data-item-id="${movedId}"]`)!;
    expect(moved.classList.contains('requirement-moved')).toBe(true);
    expect(moved.textContent).toContain('Moved');
    expect(page.querySelector('[role="status"]')?.textContent).toContain('moved');
    fixture.destroy();
  });

  it('selects an invalid added item instead of sending an incomplete draft', async () => {
    const { fixture, page, controller } = await open();
    controller.add();
    await fixture.whenStable();
    button(page, 'Save changes').click();
    await fixture.whenStable();
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('Select a type');
    expect(save).not.toHaveBeenCalled();
    expect(controller.selected()?.isNew).toBe(true);
    for (const label of ['Type', 'Title', 'Description']) {
      const input = page.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;
      expect(input.getAttribute('aria-invalid')).toBe('true');
      expect(input.style.borderColor).toBe('rgb(220, 38, 38)');
      expect(page.querySelector(`#${input.getAttribute('aria-describedby')}`)).not.toBeNull();
    }
    controller.updateField('type', 'task');
    await fixture.whenStable();
    const parent = page.querySelector<HTMLSelectElement>('[aria-label="Parent"]')!;
    expect(parent.required).toBe(true);
    expect(parent.getAttribute('aria-invalid')).toBe('true');
    controller.updateField('type', 'feature');
    controller.updateField('title', 'New feature');
    controller.updateField('description', 'Complete description');
    await fixture.whenStable();
    expect(parent.required).toBe(false);
    expect(parent.disabled).toBe(true);
    expect(parent.textContent).toContain('No parent required');
    expect(page.querySelector('[aria-invalid="true"]')).toBeNull();

  });
});
