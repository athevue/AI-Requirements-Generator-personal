import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { API_URL, AuthService } from '../../core/services/auth.service';
import { FileUpload } from './file-upload/file-upload';
import {
  buildRequirementsCsv,
  downloadRequirementsCsv,
  METRIC_COLUMNS,
  parseRequirementRows,
} from '../requirements-export/requirements-export';

@Component({
  imports: [FileUpload],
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

  protected readonly selectedFiles = signal<File[]>([]);

  protected onFilesChanged(files: File[]): void {
    this.selectedFiles.set(files);
  }

  // Signals for generating requirements
  protected readonly sourceText = signal('');
  protected readonly isGenerating = signal(false);
  protected readonly generatedSummary = signal('');
  protected readonly saveError = signal('');
  protected readonly generationError = signal('');

  // Turn each line of the summary into a row for the results panel
  protected readonly requirementRows = computed(() => {
    return parseRequirementRows(this.generatedSummary());
  });

  protected metricSummary(metrics: Record<string, string>): string {
    return METRIC_COLUMNS.filter((name) => metrics[name])
      .map((name) => `${name}: ${metrics[name]}`)
      .join(' · ');
  }

  // Export in Azure DevOps import format: hierarchy via Title 1/2/3 columns
  protected exportCsv(): void {
    const file = buildRequirementsCsv(this.generatedSummary());
    if (!file) {
      this.generationError.set('No Feature, Backlog Item, or Task rows to export.');
      return;
    }
    downloadRequirementsCsv(file);
  }

  // Generate requirements method
  protected async generateRequirements(): Promise<void> {
    if (this.isGenerating()) return;

    this.generationError.set('');

    const text = this.sourceText().trim();
    const files = this.selectedFiles();

    // Text input must be 20k or less
    if (text.length > 20_000) {
      this.generationError.set('Keep your description to 20,000 characters or less.');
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

    const body = new FormData();

    if (files.length === 1) {
      body.append('file', files[0]);
    } else {
      body.append('text', text);
    }

    this.isGenerating.set(true);
    this.generatedSummary.set('');
    this.saveError.set('');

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

      this.generatedSummary.set(result.summary);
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
