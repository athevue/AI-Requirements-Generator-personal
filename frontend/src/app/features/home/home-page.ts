import { Component, signal } from '@angular/core';
import { UrbanScienceBrand } from '../../shared/components/urban-science-brand/urban-science-brand';
import { FileUpload } from './file-upload/file-upload';

@Component({
  imports: [UrbanScienceBrand, FileUpload],
  selector: 'app-home-page',
  templateUrl: './home-page.html',
})
export class HomePage {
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
}
