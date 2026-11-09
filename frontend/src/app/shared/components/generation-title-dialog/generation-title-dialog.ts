import {
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import {
  GenerationHistoryApi,
  type HistoryTitleUpdate,
} from '../../../core/services/generation-history-api';

@Component({
  host: { class: 'inline-flex shrink-0' },
  selector: 'app-generation-title-dialog',
  templateUrl: './generation-title-dialog.html',
})
export class GenerationTitleDialog {
  private readonly api = inject(GenerationHistoryApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly titleInput = viewChild.required<ElementRef<HTMLInputElement>>('titleInput');
  readonly generationId = input.required<string>();
  readonly title = input.required<string>();
  readonly saved = output<HistoryTitleUpdate>();
  protected readonly saving = signal(false);
  protected readonly error = signal('');

  protected open(): void {
    this.error.set('');
    const input = this.titleInput().nativeElement;
    input.value = this.title();
    this.dialog().nativeElement.showModal();
    input.select();
  }

  protected cancel(event: Event): void {
    event.preventDefault();
    if (!this.saving()) this.dialog().nativeElement.close();
  }

  protected save(event: Event, value: string): void {
    event.preventDefault();
    if (this.saving()) return;
    const title = value.trim();
    if (!title || title.length > 160) {
      this.error.set('Enter a title of 1 to 160 characters.');
      this.titleInput().nativeElement.focus();
      return;
    }

    this.error.set('');
    this.saving.set(true);
    this.api
      .rename(this.generationId(), title)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (entry) => {
          this.saving.set(false);
          this.dialog().nativeElement.close();
          this.saved.emit(entry);
        },
        error: (error: HttpErrorResponse) => {
          this.saving.set(false);
          this.error.set(
            error.status === 401
              ? 'Your session has expired. Log in again to rename this generation.'
              : error.status === 404
                ? 'This generation is no longer available.'
                : 'Unable to save the title. Please try again.',
          );
        },
      });
  }
}
