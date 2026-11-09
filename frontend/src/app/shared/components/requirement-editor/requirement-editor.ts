import {
  AfterViewInit,
  afterRenderEffect,
  booleanAttribute,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  HostListener,
  OnInit,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { METRIC_COLUMNS } from '../../../features/requirements-export/requirements-export';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  GenerationHistoryApi,
  HistoryDetail,
  type HistoryTitleUpdate,
} from '../../../core/services/generation-history-api';
import {
  DropPosition,
  REQUIREMENT_TYPES,
  RequirementEditorController,
} from './requirement-editor-controller';
import {
  buildRequirementsCsv,
  downloadRequirementsCsv,
} from '../../../features/requirements-export/requirements-export';
import { RequirementsContent } from '../requirements-content/requirements-content';
import { GenerationTitleDialog } from '../generation-title-dialog/generation-title-dialog';

@Component({
  selector: 'app-requirement-editor',
  imports: [FormsModule, DatePipe, GenerationTitleDialog, RequirementsContent],
  providers: [RequirementEditorController],
  templateUrl: './requirement-editor.html',
  styles: `
    @keyframes moved-requirement {
      from {
        background-color: #dbeafe;
      }
      to {
        background-color: white;
      }
    }
    .requirement-moved {
      animation: moved-requirement 2.5s ease-out;
    }
    @media (prefers-reduced-motion: reduce) {
      .requirement-moved {
        animation: none;
        background-color: #dbeafe;
      }
    }
  `,
})
export class RequirementEditor implements OnInit, AfterViewInit {
  readonly summary = input.required<string>();
  readonly generationId = input<string | null>(null);
  readonly sourceName = input('Text description');
  readonly title = input('Generated requirements');
  readonly updatedAt = input<string | null>(null);
  readonly startInEditMode = input(false);
  readonly cancelToView = input(false);
  readonly canRename = input(false, { transform: booleanAttribute });
  readonly renameInViewMode = input(false, { transform: booleanAttribute });
  private persistedSummary = '';
  protected readonly editMode = signal(false);
  readonly saved = output<HistoryDetail>();
  readonly titleSaved = output<HistoryTitleUpdate>();
  readonly closed = output<void>();
  readonly controller = inject(RequirementEditorController);
  protected readonly previewRows = computed(() => this.controller.items().map((item) => item.row));
  protected readonly types = REQUIREMENT_TYPES;
  protected readonly saving = signal(false);
  protected readonly movedId = signal<string | null>(null);
  private moveTimer: ReturnType<typeof setTimeout> | null = null;
  private observedMove: { id: string } | null = null;
  protected readonly dragging = signal<string | null>(null);
  protected readonly dropTarget = signal<{ id: string; position: DropPosition } | null>(null);
  protected readonly saveError = signal('');
  protected readonly confirmation = signal<'discard' | 'discard-edit' | 'delete' | null>(null);
  private readonly api = inject(GenerationHistoryApi);
  private savedGenerationId: string | null = null;
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('editorDialog');
  private readonly confirmDialog =
    viewChild.required<ElementRef<HTMLDialogElement>>('confirmDialog');

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.stopDragScroll();
      if (this.moveTimer !== null) clearTimeout(this.moveTimer);
    });
    afterRenderEffect(() => {
      const move = this.controller.lastMove();
      const justMoved = move !== null && move !== this.observedMove;
      this.observedMove = move;
      const selectedId = this.controller.selectedId();
      const id = justMoved ? move.id : selectedId;
      if (justMoved) {
        this.movedId.set(id);
        if (this.moveTimer !== null) clearTimeout(this.moveTimer);
        this.moveTimer = setTimeout(() => this.movedId.set(null), 3000);
      }
      const target = this.dialog().nativeElement.querySelector<HTMLElement>(
        `[data-item-id="${id}"]`,
      );
      const viewport = target?.closest<HTMLElement>('[data-requirement-list]');
      if (target && viewport) {
        const top = target.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
        if (top < 0 || top > viewport.clientHeight - 48) {
          const scrollTop = viewport.scrollTop + top - 8;
          if (justMoved && typeof viewport.scrollTo === 'function') {
            viewport.scrollTo({
              top: scrollTop,
              behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
                ? 'instant'
                : 'smooth',
            });
          } else {
            viewport.scrollTop = scrollTop;
          }
        }
      }
    });
  }

  ngOnInit(): void {
    this.persistedSummary = this.summary();
    this.controller.load(this.persistedSummary);
    if (this.startInEditMode()) this.startEditing();
  }

  protected exportRequirements(): void {
    const file = buildRequirementsCsv(this.previewRows());
    if (file) downloadRequirementsCsv(file);
  }

  ngAfterViewInit(): void {
    this.openDialog(this.dialog().nativeElement);
  }

  protected metricText(metrics: Record<string, string>): string {
    return METRIC_COLUMNS.filter((name) => metrics[name])
      .map((name) => `${name}: ${metrics[name]}`)
      .join(' · ');
  }

  protected startEditing(): void {
    const items = this.controller.items();
    this.controller.select(items.length === 1 ? items[0].id : null);
    this.editMode.set(true);
  }

  protected startDrag(event: DragEvent, id: string): void {
    if (this.saving() || !event.dataTransfer) {
      event.preventDefault();
      return;
    }
    this.controller.endEditGroup();
    this.dragging.set(id);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', id);
  }

  protected dragOver(event: DragEvent, id: string): void {
    this.dropTarget.set(null);
    const source = this.dragging();
    if (!source || this.saving()) return;
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const fraction = (event.clientY - rect.top) / rect.height;
    const position: DropPosition =
      fraction < 0.25 ? 'before' : fraction > 0.75 ? 'after' : 'inside';
    if (!this.controller.canDrop(source, id, position)) {
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'none';
      return;
    }
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    this.dropTarget.set({ id, position });
  }

  private scrollTimer: ReturnType<typeof setInterval> | null = null;
  private scrollSpeed = 0;

  protected scrollWhileDragging(event: DragEvent): void {
    if (!this.dragging() || this.saving()) return;
    const viewport = event.currentTarget as HTMLElement;
    const rect = viewport.getBoundingClientRect();
    const edge = Math.min(72, rect.height / 3);
    const y = event.clientY;
    this.scrollSpeed =
      edge > 0 && y >= rect.top && y <= rect.bottom
        ? y < rect.top + edge
          ? -Math.ceil(14 * (1 - (y - rect.top) / edge))
          : y > rect.bottom - edge
            ? Math.ceil(14 * (1 - (rect.bottom - y) / edge))
            : 0
        : 0;
    if (!this.scrollSpeed) {
      this.stopDragScroll();
      return;
    }
    // Keep scrolling even when the pointer is held still at the edge.
    if (this.scrollTimer === null) {
      this.scrollTimer = setInterval(() => {
        viewport.scrollTop += this.scrollSpeed;
      }, 16);
    }
  }

  protected leaveDragViewport(event: DragEvent): void {
    const viewport = event.currentTarget as HTMLElement;
    if (event.relatedTarget instanceof Node && viewport.contains(event.relatedTarget)) return;
    this.stopDragScroll();
  }

  private stopDragScroll(): void {
    if (this.scrollTimer !== null) clearInterval(this.scrollTimer);
    this.scrollTimer = null;
    this.scrollSpeed = 0;
  }

  protected dropRequirement(event: DragEvent, id: string): void {
    event.preventDefault();
    this.dragOver(event, id);
    const target = this.dropTarget();
    const source = this.dragging();
    if (!this.saving() && source && target)
      this.controller.drop(source, target.id, target.position);
    this.endDrag();
  }

  protected endDrag(): void {
    this.stopDragScroll();
    this.dragging.set(null);
    this.dropTarget.set(null);
  }

  @HostListener('window:beforeunload', ['$event'])
  protected beforeUnload(event: BeforeUnloadEvent): void {
    if (!this.controller.dirty() && !this.saving()) return;
    event.preventDefault();
    event.returnValue = '';
  }

  protected cancelEditing(): void {
    if (this.saving()) return;
    if (!this.cancelToView()) {
      this.requestClose();
      return;
    }
    if (this.controller.dirty()) {
      this.confirmation.set('discard-edit');
      this.openDialog(this.confirmDialog().nativeElement);
      return;
    }
    this.returnToView();
  }

  private returnToView(): void {
    this.endDrag();
    this.controller.load(this.persistedSummary);
    this.saveError.set('');
    this.editMode.set(false);
  }

  protected requestClose(): void {
    if (this.saving()) return;
    if (this.controller.dirty()) {
      this.confirmation.set('discard');
      this.openDialog(this.confirmDialog().nativeElement);
      return;
    }
    this.finish();
  }

  protected onDialogCancel(event: Event): void {
    event.preventDefault();
    this.requestClose();
  }

  private backdropPointerDown = false;

  protected onBackdropPointerDown(event: PointerEvent): void {
    this.backdropPointerDown = this.isBackdropEvent(event);
  }

  protected onBackdropClick(event: MouseEvent): void {
    const startedOnBackdrop = this.backdropPointerDown;
    this.backdropPointerDown = false;
    if (startedOnBackdrop && this.isBackdropEvent(event)) this.requestClose();
  }

  private isBackdropEvent(event: MouseEvent): boolean {
    const dialog = this.dialog().nativeElement;
    if (event.target !== dialog) return false;
    const rect = dialog.getBoundingClientRect();
    return (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    );
  }

  protected requestDelete(): void {
    if (this.saving() || !this.controller.selected()) return;
    this.confirmation.set('delete');
    this.openDialog(this.confirmDialog().nativeElement);
  }

  protected dismissConfirmation(event?: Event): void {
    event?.preventDefault();
    this.closeDialog(this.confirmDialog().nativeElement);
    this.confirmation.set(null);
  }

  protected confirmAction(): void {
    const action = this.confirmation();
    this.dismissConfirmation();
    if (action === 'discard') this.finish();
    else if (action === 'discard-edit') this.returnToView();
    else if (action === 'delete') this.controller.deleteSelected();
  }

  protected save(): void {
    if (this.saving() || this.controller.validate()) return;
    this.saving.set(true);
    this.saveError.set('');
    this.api
      .save(
        this.savedGenerationId ?? this.generationId(),
        this.controller.rowsForSave(),
        this.sourceName(),
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (detail) => {
          this.saving.set(false);
          this.savedGenerationId = detail.id;
          this.persistedSummary = detail.summary ?? '';
          this.controller.load(this.persistedSummary);
          this.controller.status.set('Changes saved.');
          this.editMode.set(false);
          this.saved.emit(detail);
        },
        error: (error: HttpErrorResponse) => {
          this.saving.set(false);
          const validationMessage =
            error.status === 400 && typeof error.error?.message === 'string'
              ? `${error.error.message} Your draft is still open.`
              : '';
          this.saveError.set(
            error.status === 401
              ? 'Your session has expired. Log in again to save your changes. Your draft is still open.'
              : error.status === 404
                ? 'This generation is no longer available. Your draft is still open.'
                : error.status === 413
                  ? 'These requirements are too large to save. Shorten the content and try again. Your draft is still open.'
                  : validationMessage ||
                    'Unable to save changes. Your draft is still here. Please try again.',
          );
        },
      });
  }

  protected parentLabel(): string {
    const item = this.controller.selected();
    if (!item?.parentId) return '';
    return (
      this.controller.items().find((entry) => entry.id === item.parentId)?.row.title ||
      'Untitled requirement'
    );
  }

  protected currentParentIsOption(): boolean {
    const selected = this.controller.selected();
    return (
      !selected?.parentId ||
      this.controller.parentOptions().some((item) => item.id === selected.parentId)
    );
  }

  private finish(): void {
    this.closeDialog(this.dialog().nativeElement);
    this.closed.emit();
  }

  private openDialog(dialog: HTMLDialogElement): void {
    if (dialog.open) return;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }

  private closeDialog(dialog: HTMLDialogElement): void {
    if (typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
  }
}
