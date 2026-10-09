import { Component, output, signal } from '@angular/core';

// 10MB
const MAX_FILE_SIZE = 10 * 1024 * 1024;

@Component({
  selector: 'app-file-upload',
  templateUrl: './file-upload.html',
})
export class FileUpload {
  readonly filesChanged = output<File[]>();

  protected readonly files = signal<File[]>([]);
  protected readonly errors = signal<string[]>([]);
  protected readonly isDragging = signal(false);

  protected onFileInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.addFiles(input.files);
    input.value = '';
  }

  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.isDragging.set(true);
  }

  protected onDragLeave(event: DragEvent): void {
    event.preventDefault();
    this.isDragging.set(false);
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.isDragging.set(false);
    this.addFiles(event.dataTransfer?.files ?? null);
  }

  protected removeFile(fileToRemove: File): void {
    const files = this.files().filter((file) => file !== fileToRemove);
    this.files.set(files);
    this.filesChanged.emit(files);
  }

  protected formatFileSize(file: File): string {
    if (file.size < 1024 * 1024) {
      return `${file.size === 0 ? 0 : Math.max(1, Math.round(file.size / 1024))} KB`;
    }

    return `${(file.size / (1024 * 1024)).toFixed(1)} MB`;
  }

  private addFiles(fileList: FileList | null): void {
    if (!fileList?.length) return;

    const files = [...this.files()];
    const errors: string[] = [];

    for (const file of Array.from(fileList)) {
      const extension = file.name.split('.').pop()?.toLowerCase();
      if (extension !== 'txt' && extension !== 'pdf' && extension !== 'docx') {
        errors.push(`${file.name}: choose a TXT, PDF, or DOCX file.`);
        continue;
      }

      if (file.size > MAX_FILE_SIZE) {
        errors.push(`${file.name}: the file must be 10 MB or smaller.`);
        continue;
      }

      const alreadyAdded = files.some(
        (existingFile) =>
          existingFile.name === file.name &&
          existingFile.size === file.size &&
          existingFile.lastModified === file.lastModified,
      );
      if (!alreadyAdded) files.push(file);
    }

    this.files.set(files);
    this.errors.set(errors);
    this.filesChanged.emit(files);
  }
}
