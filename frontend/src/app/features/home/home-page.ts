import { Component, signal } from '@angular/core';
import { UrbanScienceBrand } from '../../shared/components/urban-science-brand/urban-science-brand';

@Component({
  imports: [UrbanScienceBrand],
  selector: 'app-home-page',
  templateUrl: './home-page.html',
})
export class HomePage {
  protected readonly menuOpen = signal(false);

  protected openMenu(): void {
    this.menuOpen.set(true);
  }

  protected closeMenu(): void {
    this.menuOpen.set(false);
  }
}
