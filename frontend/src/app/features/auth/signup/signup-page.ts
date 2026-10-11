import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthError, AuthService } from '../../../core/services/auth.service';
import { UrbanScienceBrand } from '../../../shared/components/urban-science-brand/urban-science-brand';
import { EMAIL_PATTERN, PASSWORD_RULES, unmetPasswordRules } from '../auth-rules';

// Fails while the password is missing any rule from auth-rules.ts
function passwordRules(control: AbstractControl<string>): ValidationErrors | null {
  return unmetPasswordRules(control.value).length > 0 ? { passwordRules: true } : null;
}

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
  protected readonly showPassword = signal(false);
  protected readonly showConfirm = signal(false);
  protected readonly submitted = signal(false); // turns missing password rules red

  // The form's fields and their rules (the backend checks them again)
  protected readonly form = inject(FormBuilder).nonNullable.group({
    email: ['', [Validators.required, Validators.pattern(EMAIL_PATTERN)]],
    password: ['', [Validators.required, passwordRules]],
    confirmPassword: ['', Validators.required],
  });

  private readonly password = toSignal(this.form.controls.password.valueChanges, {
    initialValue: '',
  });
  private readonly confirmPassword = toSignal(this.form.controls.confirmPassword.valueChanges, {
    initialValue: '',
  });

  // Each rule with whether the current password meets it, for the checklist
  protected readonly passwordChecklist = computed(() =>
    PASSWORD_RULES.map((rule) => ({ label: rule.label, met: rule.test(this.password()) })),
  );

  // null until the user starts typing in the confirm box
  protected readonly passwordsMatch = computed(() =>
    this.confirmPassword() ? this.confirmPassword() === this.password() : null,
  );

  protected async submit(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid || this.passwordsMatch() === false) {
      this.form.markAllAsTouched(); // show every field's error
      return;
    }
    const { email, password } = this.form.getRawValue();
    this.loading.set(true);
    this.error.set('');
    try {
      await this.auth.signup(email, password);
      await this.router.navigateByUrl('/'); // back to the dashboard, signed in
    } catch (err) {
      // "Already registered" goes under the email box. Typing in it again clears it.
      if (err instanceof AuthError && err.field === 'email') {
        this.form.controls.email.setErrors({ taken: err.message });
      } else {
        this.error.set(err instanceof Error ? err.message : 'Something went wrong.');
      }
    } finally {
      this.loading.set(false);
    }
  }
}
