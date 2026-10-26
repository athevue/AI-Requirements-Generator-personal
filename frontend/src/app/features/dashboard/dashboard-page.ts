import { DatePipe } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { GenerationHistoryApi, HistoryEntry } from '../../core/services/generation-history-api';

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
}
