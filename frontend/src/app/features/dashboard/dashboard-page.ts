import { RequirementsContent } from '../../shared/components/requirements-content/requirements-content';
import { RequirementEditor } from '../../shared/components/requirement-editor/requirement-editor';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, EMPTY, of, Subject, switchMap, timer, type Subscription } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import {
  GenerationHistoryApi,
  HistoryEntry,
  HistoryDetail,
  type HistoryTitleUpdate,
} from '../../core/services/generation-history-api';
import {
  buildRequirementsCsv,
  downloadRequirementsCsv,
  parseRequirementRows,
} from '../requirements-export/requirements-export';

@Component({
  host: { class: 'flex min-h-0 min-w-0 flex-1 flex-col' },
  imports: [DatePipe, RouterLink, RequirementsContent, RequirementEditor],
  selector: 'app-dashboard-page',
  templateUrl: './dashboard-page.html',
})
export class DashboardPage {
  private readonly api = inject(GenerationHistoryApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly listRequests = new Subject<{ page: number; search: string; delay: number }>();
  protected readonly entries = signal<HistoryEntry[]>([]);
  protected readonly search = signal('');
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly page = signal(1);
  protected readonly hasMore = signal(false);
  protected readonly emptyHistory = computed(
    () =>
      !this.loading() &&
      !this.error() &&
      !this.search().trim() &&
      this.page() === 1 &&
      !this.hasMore() &&
      this.entries().length === 0,
  );
  protected readonly exportingId = signal<string | null>(null);
  protected readonly exportError = signal<{ id: string; message: string } | null>(null);
  private detailSubscription?: Subscription;
  protected readonly detailLoading = signal(false);
  protected readonly detailError = signal('');
  protected readonly savedSummary = signal<string | null>(null);
  protected readonly requirementRows = computed(() =>
    parseRequirementRows(this.savedSummary() ?? ''),
  );
  protected readonly selectedEntry = signal<HistoryEntry | null>(null);
  protected readonly editing = signal(false);
  protected readonly editStatus = signal('');
  private detailDialog?: HTMLDialogElement;

  constructor() {
    this.listRequests
      .pipe(
        switchMap(({ page, search, delay }) =>
          (delay ? timer(delay) : of(0)).pipe(
            switchMap(() => this.api.list(page, search)),
            catchError((error: HttpErrorResponse) => {
              this.error.set(
                error.status === 401
                  ? 'Your session has expired. Log in again to view your history.'
                  : 'Unable to load generation history. Please try again.',
              );
              this.loading.set(false);
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((result) => {
        this.entries.set(result.items);
        this.page.set(result.page);
        this.hasMore.set(result.hasMore);
        this.loading.set(false);
      });
    this.load();
  }

  protected openGeneration(entry: HistoryEntry, dialog: HTMLDialogElement): void {
    this.detailDialog = dialog;
    this.editStatus.set('');
    this.selectedEntry.set(entry);
    dialog.showModal();
    this.loadSelectedGeneration();
  }

  protected closeGeneration(): void {
    this.detailSubscription?.unsubscribe();
    this.detailLoading.set(false);
  }

  protected loadSelectedGeneration(): void {
    const entry = this.selectedEntry();
    if (!entry) return;
    this.detailSubscription?.unsubscribe();
    this.savedSummary.set(null);
    this.detailError.set('');
    this.detailLoading.set(true);
    this.detailSubscription = this.api
      .get(entry.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (detail) => {
          this.selectedEntry.set({ ...detail, hasSummary: detail.summary !== null });
          this.savedSummary.set(detail.summary);
          this.detailLoading.set(false);
          if (detail.summary !== null) {
            this.detailDialog?.close();
            this.editing.set(true);
          }
        },
        error: (error: HttpErrorResponse) => {
          this.detailError.set(
            error.status === 401
              ? 'Your session has expired. Log in again to view this generation.'
              : error.status === 404
                ? 'This generation is no longer available.'
                : 'Unable to load saved requirements. Please try again.',
          );
          this.detailLoading.set(false);
        },
      });
  }

  protected editorSaved(detail: HistoryDetail): void {
    const updated = { ...detail, hasSummary: detail.summary !== null };
    this.selectedEntry.set(updated);
    this.savedSummary.set(detail.summary);
    this.entries.update((entries) =>
      entries.map((entry) => (entry.id === detail.id ? updated : entry)),
    );
    this.editStatus.set('Requirements saved.');
    this.load();
  }

  protected titleSaved(entry: HistoryTitleUpdate): void {
    this.selectedEntry.update((selected) =>
      selected?.id === entry.id ? { ...selected, ...entry } : selected,
    );
    this.editStatus.set(`Title saved as ${entry.title}.`);
    this.load(1);
  }

  protected searchTitles(value: string): void {
    const previous = this.search().trim();
    this.search.set(value);
    const search = value.trim();
    if (search !== previous) this.load(1, search ? 250 : 0);
  }

  protected load(page = this.page(), delay = 0): void {
    this.loading.set(true);
    this.error.set('');
    this.page.set(page);
    this.listRequests.next({ page, search: this.search().trim(), delay });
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
