import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { UrbanScienceBrand } from '../urban-science-brand/urban-science-brand';

@Component({
  imports: [RouterLink, RouterLinkActive, RouterOutlet, UrbanScienceBrand],
  selector: 'app-application-shell',
  templateUrl: './application-shell.html',
})
export class ApplicationShell {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly currentUser = this.auth.currentUser;
  // Account Management only shows in the menu for admins and root
  protected readonly isAdmin = computed(() => {
    const role = this.currentUser()?.role;
    return role === 'admin' || role === 'root';
  });
  protected readonly menuOpen = signal(false);

  protected async logout(): Promise<void> {
    await this.auth.logout();
    await this.router.navigateByUrl('/login');
  }

  protected openMenu(): void {
    this.menuOpen.set(true);
  }

  protected closeMenu(): void {
    this.menuOpen.set(false);
  }
}
