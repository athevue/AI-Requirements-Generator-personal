import { DatePipe } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { GenerationHistoryApi, HistoryEntry } from '../../core/services/generation-history-api';
import {
  buildRequirementsCsv,
  downloadRequirementsCsv,
} from '../requirements-export/requirements-export';

@Component({
  imports: [DatePipe],
  selector: 'app-dashboard-page',
  templateUrl: './dashboard-page.html',
})
export class DashboardPage {
  private readonly api = inject(GenerationHistoryApi);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly entries = signal<HistoryEntry[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly page = signal(1);
  protected readonly hasMore = signal(false);
  protected readonly exportingId = signal<string | null>(null);
  protected readonly exportError = signal<{ id: string; message: string } | null>(null);

  constructor() {
    this.load();
  }

  protected load(page = this.page()): void {
    if (this.loading()) return;
    this.loading.set(true);
    this.error.set('');
    this.api
      .list(page)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.entries.set(result.items);
          this.page.set(result.page);
          this.hasMore.set(result.hasMore);
          this.loading.set(false);
        },
        error: (error: HttpErrorResponse) => {
          this.error.set(
            error.status === 401
              ? 'Your session has expired. Log in again to view your history.'
              : 'Unable to load generation history. Please try again.',
          );
          this.loading.set(false);
        },
      });
  }

  protected export(entry: HistoryEntry): void {
    if (this.exportingId()) return;
    this.exportError.set(null);
    if (!entry.hasSummary) {
      this.exportError.set({
        id: entry.id,
        message: 'This saved generation does not include requirements to export.',
      });
      return;
    }

    this.exportingId.set(entry.id);
    this.api
      .get(entry.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ summary }) => {
          if (summary === null) {
            this.exportError.set({
              id: entry.id,
              message: 'This saved generation does not include requirements to export.',
            });
          } else {
            const file = buildRequirementsCsv(summary);
            if (file) {
              downloadRequirementsCsv(file);
            } else {
              this.exportError.set({
                id: entry.id,
                message: 'No Feature, Backlog Item, or Task rows to export.',
              });
            }
          }
          this.exportingId.set(null);
        },
        error: (error: HttpErrorResponse) => {
          this.exportError.set({
            id: entry.id,
            message:
              error.status === 401
                ? 'Your session has expired. Log in again to export this generation.'
                : 'Unable to load this generation for export. Please try again.',
          });
          this.exportingId.set(null);
        },
      });
  }
}
