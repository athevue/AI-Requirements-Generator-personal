import { Component, computed, HostListener, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { API_URL, AuthService } from '../../core/services/auth.service';
import { RequirementsContent } from '../../shared/components/requirements-content/requirements-content';
import { FileUpload } from './file-upload/file-upload';
import {
  buildRequirementsCsv,
  downloadRequirementsCsv,
  parseRequirementRows,
} from '../requirements-export/requirements-export';

interface RequirementRow {
  isNew?: boolean;
  type: string;
  label: string;
  title: string;
  description: string;
  metrics: Record<string, string>;
}

@Component({
  host: { class: 'flex min-h-0 min-w-0 flex-1 flex-col' },
  imports: [FileUpload, FormsModule, RequirementsContent],
  selector: 'app-home-page',
  templateUrl: './home-page.html',
})
export class HomePage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  private async logout(): Promise<void> {
    await this.auth.logout();
    await this.router.navigateByUrl('/login');
  }

  private savedDraft?: { id: string; source: string | File };

  protected readonly selectedFiles = signal<File[]>([]);

  protected onFilesChanged(files: File[]): void {
    this.selectedFiles.set(files);
  }

  // Signals for generating requirements
  protected readonly sourceText = signal('');
  protected readonly sourceWordCount = computed(() => this.sourceText().match(/\S+/g)?.length ?? 0);
  protected readonly isGenerating = signal(false);
  protected readonly generatedSummary = signal('');
  protected readonly saveError = signal('');
  protected readonly generationError = signal('');
  private readonly savedRows = signal<RequirementRow[] | null>(null);
  protected readonly draftRows = signal<RequirementRow[] | null>(null);
  protected readonly editError = signal('');
  protected readonly editStatus = signal('');
  protected readonly pendingDeleteIndex = signal<number | null>(null);
  private readonly undoHistory = signal<RequirementRow[][]>([]);
  protected readonly canUndo = computed(() => this.undoHistory().length > 0);

  private hasPageContent(): boolean {
    return Boolean(
      this.sourceText().trim() ||
      this.selectedFiles().length ||
      this.generatedSummary() ||
      this.isGenerating() ||
      this.draftRows() !== null,
    );
  }

  @HostListener('window:beforeunload', ['$event'])
  protected warnBeforeUnload(event: BeforeUnloadEvent): void {
    if (!this.hasPageContent()) return;
    event.preventDefault();
    event.returnValue = '';
  }

  private rememberDraft(): void {
    const rows = this.draftRows();
    if (rows !== null) {
      this.undoHistory.update((history) => [...history.slice(-99), rows]);
    }
  }

  protected undoEdit(): void {
    const history = this.undoHistory();
    if (this.draftRows() === null || history.length === 0) return;
    this.draftRows.set(history[history.length - 1]);
    this.undoHistory.set(history.slice(0, -1));
    this.editError.set('');
    this.editStatus.set('Last change undone.');
  }

  // Turn each line of the summary into a row for the results panel
  protected readonly requirementRows = computed(() => {
    const saved = this.savedRows();
    if (saved !== null) return saved;
    return parseRequirementRows(this.generatedSummary());
  });

  protected startEditing(): void {
    this.undoHistory.set([]);
    this.draftRows.set(
      this.requirementRows().map((row) => ({ ...row, metrics: { ...row.metrics } })),
    );
    this.editError.set('');
    this.editStatus.set('');
  }

  protected updateDraft(
    index: number,
    field: 'type' | 'title' | 'description',
    value: string,
  ): void {
    if (this.draftRows()?.[index]?.[field] === value) return;
    this.rememberDraft();
    this.draftRows.update(
      (rows) => rows?.map((row, i) => (i === index ? { ...row, [field]: value } : row)) ?? null,
    );
    this.editError.set('');
  }

  protected updateMetric(index: number, name: string, value: string): void {
    if (this.draftRows()?.[index]?.metrics[name] === value) return;
    this.rememberDraft();
    this.draftRows.update(
      (rows) =>
        rows?.map((row, i) =>
          i === index ? { ...row, metrics: { ...row.metrics, [name]: value } } : row,
        ) ?? null,
    );
    this.editError.set('');
  }

  protected editableMetrics(type: string): string[] {
    if (type === 'text' || !type) return [];
    return type === 'task'
      ? ['Priority', 'Remaining Work']
      : ['Priority', 'Effort', 'Business Value', 'Time Criticality'];
  }

  protected metricOptions(name: string, current = ''): string[] {
    const values =
      name === 'Priority'
        ? [1, 2, 3, 4]
        : name === 'Effort'
          ? [1, 2, 3, 5, 8, 13, 21]
          : name === 'Remaining Work'
            ? Array.from({ length: 169 }, (_, i) => i)
            : Array.from({ length: 100 }, (_, i) => i + 1);
    const options = values.map(String);
    // Preserve a generated estimate outside the usual choices until the user changes it.
    return current && !options.includes(current) ? [current, ...options] : options;
  }

  protected addRequirement(): void {
    this.rememberDraft();
    this.draftRows.update((rows) => [
      ...(rows ?? []),
      { type: '', label: '', title: '', description: '', metrics: {}, isNew: true },
    ]);
    this.editError.set('');
  }

  protected requestDelete(index: number, dialog: HTMLDialogElement): void {
    this.pendingDeleteIndex.set(index);
    dialog.showModal();
  }

  protected confirmDelete(): void {
    const index = this.pendingDeleteIndex();
    if (index === null) return;
    this.deleteRequirement(index);
    this.pendingDeleteIndex.set(null);
  }

  protected deleteRequirement(index: number): void {
    this.rememberDraft();
    this.draftRows.update((rows) => rows?.filter((_, i) => i !== index) ?? null);
    this.editError.set('');
  }

  protected cancelEditing(dialog: HTMLDialogElement): void {
    const snapshot = (rows: RequirementRow[]) =>
      JSON.stringify(
        rows.map((row) => ({
          type: row.type,
          title: row.title,
          description: row.description,
          metrics: Object.entries(row.metrics)
            .filter(([, value]) => value !== '')
            .sort(),
        })),
      );
    const draft = this.draftRows();
    if (draft === null) return;
    if (snapshot(draft) !== snapshot(this.requirementRows())) {
      dialog.showModal();
      return;
    }
    this.discardEdits();
  }

  protected discardEdits(): void {
    this.draftRows.set(null);
    this.undoHistory.set([]);
    this.editError.set('');
    this.editStatus.set('Changes discarded.');
  }

  protected saveEdits(): void {
    const rows = this.draftRows();
    if (rows === null) return;
    for (const [index, row] of rows.entries()) {
      if (!['feature', 'backlog item', 'task', 'text'].includes(row.type)) {
        this.editError.set(`Item ${index + 1}: select a type.`);
        return;
      }
      if (!(row.type === 'text' ? row.description : row.title).trim()) {
        this.editError.set(`Item ${index + 1}: enter ${row.type === 'text' ? 'text' : 'a title'}.`);
        return;
      }
      if (row.isNew && !row.description.trim()) {
        this.editError.set(`Item ${index + 1}: enter a description.`);
        return;
      }
      for (const name of this.editableMetrics(row.type)) {
        const value = row.metrics[name]?.trim();
        if (!value) continue;
        const number = Number(value);
        const valid =
          /^\d+$/.test(value) &&
          Number.isSafeInteger(number) &&
          (name === 'Priority'
            ? number >= 1 && number <= 4
            : name === 'Effort'
              ? [1, 2, 3, 5, 8, 13, 21].includes(number)
              : name === 'Remaining Work'
                ? number >= 0
                : number >= 1 && number <= 100);
        if (!valid) {
          this.editError.set(
            `Item ${index + 1}: check ${name}. Use the values shown below the fields.`,
          );
          return;
        }
      }
    }
    const labels: Record<string, string> = {
      feature: 'Feature',
      'backlog item': 'Backlog item',
      task: 'Task',
      text: '',
    };
    this.savedRows.set(
      rows.map((row) => ({
        ...row,
        isNew: false,
        label: labels[row.type],
        title: row.title.trim(),
        description: row.description.trim(),
        metrics: Object.fromEntries(
          this.editableMetrics(row.type)
            .filter((name) => row.metrics[name]?.trim())
            .map((name) => [name, row.metrics[name].trim()]),
        ),
      })),
    );
    this.draftRows.set(null);
    this.undoHistory.set([]);
    this.editError.set('');
    this.generationError.set('');
    this.editStatus.set('Changes saved. CSV exports include your edits.');
  }

  // Export in Azure DevOps import format: hierarchy via Title 1/2/3 columns
  protected exportCsv(): void {
    const file = buildRequirementsCsv(this.requirementRows());
    if (!file) {
      this.generationError.set('No Feature, Backlog Item, or Task rows to export.');
      return;
    }
    downloadRequirementsCsv(file);
  }

  // Generate requirements method
  protected async generateRequirements(): Promise<void> {
    if (this.isGenerating() || this.draftRows() !== null) return;

    this.generationError.set('');

    const text = this.sourceText().trim();
    const files = this.selectedFiles();

    if (this.sourceWordCount() > 20_000) {
      this.generationError.set(
        `Your description contains ${this.sourceWordCount().toLocaleString('en-US')} words. The limit is 20,000 words.`,
      );
      return;
    }

    // The backend accepts either text or one file per request
    if (!text && files.length === 0) {
      this.generationError.set('Enter a description or import a file.');
      return;
    }

    // Must be either just one file or a description
    if (files.length > 1 || (text && files.length > 0)) {
      this.generationError.set(
        'Use either a description or one file. Remove the extra input first.',
      );
      return;
    }

    const source = files[0] ?? text;
    // A changed source or a fresh page starts a new draft.
    if (this.savedDraft?.source !== source) this.savedDraft = undefined;
    const body = new FormData();
    if (this.savedDraft) body.append('generationId', this.savedDraft.id);

    if (files.length === 1) {
      body.append('file', files[0]);
    } else {
      body.append('text', text);
    }

    this.isGenerating.set(true);

    // POSTing a request to the backend via summary endpoint
    try {
      const response = await fetch(`${API_URL}/summary`, {
        method: 'POST',
        body,
        credentials: 'include', // sends the session cookie
      });

      // The session expired, so log in again
      if (response.status === 401) {
        await this.logout();
        return;
      }

      if (!response.ok) {
        const errorBody = await response.json().catch(() => null);
        const message = errorBody?.message;

        throw new Error(
          typeof message === 'string' ? message : 'Generation failed. Please try again.',
        );
      }

      const result = await response.json();

      if (typeof result.summary !== 'string') {
        throw new Error('The backend returned an unexpected response.');
      }

      this.savedRows.set(null);
      this.editStatus.set('');
      this.generatedSummary.set(result.summary);
      if (result.saved === true && typeof result.entry?.id === 'string') {
        this.savedDraft = { id: result.entry.id, source };
      }
      this.saveError.set(
        result.saved === false
          ? typeof result.saveError === 'string'
            ? result.saveError
            : 'The Dashboard entry could not be saved. Export your requirements before leaving.'
          : '',
      );
    } catch (error) {
      this.generationError.set(
        error instanceof Error ? error.message : 'Unable to connect to the backend.',
      );
    } finally {
      this.isGenerating.set(false);
    }
  }
}
