import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { UrbanScienceBrand } from '../../../shared/components/urban-science-brand/urban-science-brand';

@Component({
  imports: [ReactiveFormsModule, RouterLink, UrbanScienceBrand],
  selector: 'app-login-page',
  templateUrl: './login-page.html',
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  // The page the user tried to open before being sent here.
  // Only paths on this site, so the link can't send them somewhere else.
  private readonly returnUrl = safePath(
    inject(ActivatedRoute).snapshot.queryParamMap.get('returnUrl'),
  );

  protected readonly error = signal('');
  protected readonly loading = signal(false);
  protected readonly showPassword = signal(false);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    email: ['', Validators.required],
    password: ['', Validators.required],
  });

  protected async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { email, password } = this.form.getRawValue();
    this.loading.set(true);
    this.error.set('');
    try {
      await this.auth.login(email, password);
      await this.router.navigateByUrl(this.returnUrl);
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      this.loading.set(false);
    }
  }
}

function safePath(url: string | null): string {
  return url?.startsWith('/') && !url.startsWith('//') ? url : '/';
}
