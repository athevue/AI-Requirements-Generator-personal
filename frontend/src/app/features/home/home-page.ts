import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { API_URL, AuthService } from '../../core/services/auth.service';
import { UrbanScienceBrand } from '../../shared/components/urban-science-brand/urban-science-brand';
import { FileUpload } from './file-upload/file-upload';

@Component({
  imports: [RouterLink, UrbanScienceBrand, FileUpload],
  selector: 'app-home-page',
  templateUrl: './home-page.html',
})
export class HomePage {
  private readonly auth = inject(AuthService);
  protected readonly currentUser = this.auth.currentUser;

  private readonly router = inject(Router);

  protected async logout(): Promise<void> {
    await this.auth.logout();
    await this.router.navigateByUrl('/login');
  }

  protected readonly menuOpen = signal(false);
  protected readonly selectedFiles = signal<File[]>([]);

  protected onFilesChanged(files: File[]): void {
    this.selectedFiles.set(files);
  }

  protected openMenu(): void {
    this.menuOpen.set(true);
  }

  protected closeMenu(): void {
    this.menuOpen.set(false);
  }

  // Signals for generating requirements
  protected readonly sourceText = signal('');
  protected readonly isGenerating = signal(false);
  protected readonly generatedSummary = signal('');
  protected readonly generationError = signal('');

  // Turn each line of the summary into a row for the results panel
  protected readonly requirementRows = computed(() => {
    const lines = this.generatedSummary().split(/\r?\n/);
    const rows = [];

    for (const line of lines) {
      const text = line.trim();
      if (text === '') {
        continue;
      }

      // Look for a Feature, Backlog Item, or Task label after an optional bullet
      const match = text.match(/^(?:[-*•]\s+)?(Feature|Backlog Item|Task):\s*(.+)$/i);
      if (!match) {
        rows.push({ type: 'text', label: '', title: '', description: line });
        continue;
      }

      const type = match[1].toLowerCase();
      let label = 'Task';
      if (type === 'feature') {
        label = 'Feature';
      } else if (type === 'backlog item') {
        label = 'Backlog item';
      }

      // Split the title and description at the first spaced dash
      const content = match[2];
      const separator = content.match(/\s+[-–—]\s+/);
      let title = content;
      let description = '';

      if (separator && separator.index !== undefined) {
        title = content.slice(0, separator.index);
        description = content.slice(separator.index + separator[0].length);
      }

      rows.push({ type, label, title, description });
    }

    return rows;
  });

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
    } catch (error) {
      this.generationError.set(
        error instanceof Error ? error.message : 'Unable to connect to the backend.',
      );
    } finally {
      this.isGenerating.set(false);
    }
  }
}
