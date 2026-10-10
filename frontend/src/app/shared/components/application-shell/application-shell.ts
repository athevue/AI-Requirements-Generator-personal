import { Component, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { UrbanScienceBrand } from '../urban-science-brand/urban-science-brand';

@Component({
  imports: [RouterLink, RouterLinkActive, RouterOutlet, UrbanScienceBrand],
  selector: 'app-application-shell',
  templateUrl: './application-shell.html',
})
export class ApplicationShell {
  private readonly auth = inject(AuthService);
  protected readonly currentUser = this.auth.currentUser;
  protected readonly menuOpen = signal(false);

  protected logout(): void {
    this.auth.logout();
  }

  protected openMenu(): void {
    this.menuOpen.set(true);
  }

  protected closeMenu(): void {
    this.menuOpen.set(false);
  }
}
