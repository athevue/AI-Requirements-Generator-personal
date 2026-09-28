import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { UrbanScienceBrand } from '../../../shared/components/urban-science-brand/urban-science-brand';

@Component({
  imports: [ReactiveFormsModule, RouterLink, UrbanScienceBrand],
  selector: 'app-signup-page',
  templateUrl: './signup-page.html',
})
export class SignupPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly error = signal(''); // message from the server
  protected readonly loading = signal(false);

  // The form's fields and their rules (the backend checks them again)
  protected readonly form = inject(FormBuilder).nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    username: ['', [Validators.required, Validators.pattern(/^[a-zA-Z0-9_]{3,30}$/)]],
    password: ['', [Validators.required, Validators.minLength(8)]],
  });

  protected async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched(); // show every field's error
      return;
    }
    const { email, username, password } = this.form.getRawValue();
    this.loading.set(true);
    this.error.set('');
    try {
      await this.auth.signup(email, username, password);
      await this.router.navigateByUrl('/'); // back to the dashboard, signed in
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      this.loading.set(false);
    }
  }
}
