import { Component, computed, HostListener, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { API_URL, AuthService } from '../../core/services/auth.service';
import { RequirementEditor } from '../../shared/components/requirement-editor/requirement-editor';
import type { HistoryDetail } from '../../core/services/generation-history-api';
import { RequirementsContent } from '../../shared/components/requirements-content/requirements-content';
import { FileUpload } from './file-upload/file-upload';
import { normalizeGeneratedSummary } from '../requirements-export/structured-requirements';
import {
  buildRequirementsCsv,
  downloadRequirementsCsv,
  parseRequirementRows,
} from '../requirements-export/requirements-export';

@Component({
  host: { class: 'flex min-h-0 min-w-0 flex-1 flex-col' },
  imports: [FileUpload, RequirementsContent, RequirementEditor],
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
  protected readonly editing = signal(false);
  protected readonly editStatus = signal('');
  protected readonly editorEntryId = signal<string | null>(null);
  protected readonly generationSourceName = signal('Text description');
  protected readonly generationTitle = signal('Generated requirements');
  protected readonly generationUpdatedAt = signal<string | null>(null);
  private generationSource?: string | File;

  private hasPageContent(): boolean {
    return Boolean(
      this.sourceText().trim() ||
      this.selectedFiles().length ||
      this.generatedSummary() ||
      this.isGenerating() ||
      this.editing(),
    );
  }

  @HostListener('window:beforeunload', ['$event'])
  protected warnBeforeUnload(event: BeforeUnloadEvent): void {
    if (!this.hasPageContent()) return;
    event.preventDefault();
    event.returnValue = '';
  }

  protected readonly requirementRows = computed(() =>
    parseRequirementRows(this.generatedSummary()),
  );

  protected startEditing(): void {
    this.editing.set(true);
  }

  protected editorSaved(detail: HistoryDetail): void {
    this.generatedSummary.set(detail.summary ?? '');
    this.editorEntryId.set(detail.id);
    this.generationSourceName.set(detail.sourceName);
    this.generationTitle.set(detail.title);
    this.generationUpdatedAt.set(detail.updatedAt);
    this.saveError.set('');
    this.generationError.set('');
    this.editStatus.set('Changes saved to Dashboard. CSV exports include your edits.');
    if (this.generationSource !== undefined) {
      this.savedDraft = { id: detail.id, source: this.generationSource };
    }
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
    if (this.isGenerating() || this.editing()) return;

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

      const summary = normalizeGeneratedSummary(result.summary);

      this.editorEntryId.set(
        result.saved === true && typeof result.entry?.id === 'string'
          ? result.entry.id
          : (this.savedDraft?.id ?? null),
      );
      this.generationSource = source;
      this.generationSourceName.set(files[0]?.name ?? 'Text description');
      this.generationTitle.set(
        typeof result.title === 'string' ? result.title : 'Generated requirements',
      );
      this.generationUpdatedAt.set(
        typeof result.entry?.updatedAt === 'string' ? result.entry.updatedAt : null,
      );
      this.editStatus.set('');
      this.generatedSummary.set(summary);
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
