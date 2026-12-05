import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { tripReturnUrl } from '../../auth-navigation';
import { parseCredentials, usernameProblem, passwordProblem } from '../../core/domain/account';
import { AuthSession } from '../../core/state/auth-session';

@Component({
  selector: 'app-auth-page',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './auth-page.html',
  styleUrl: './auth-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly session = inject(AuthSession);
  readonly signingUp = this.route.snapshot.data['signingUp'] === true;
  readonly returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
  readonly form = new FormGroup({
    username: new FormControl('', { nonNullable: true }),
    password: new FormControl('', { nonNullable: true }),
  });
  readonly error = signal<string | null>(null);

  usernameError(): string | null {
    const field = this.form.controls.username;
    return field.touched ? usernameProblem(field.value) : null;
  }

  passwordError(): string | null {
    const field = this.form.controls.password;
    if (!field.touched) return null;
    return this.signingUp
      ? passwordProblem(field.value, this.form.controls.username.value)
      : field.value
        ? null
        : 'Enter your password.';
  }

  async submit(): Promise<void> {
    if (this.session.pending()) return;
    this.form.markAllAsTouched();
    this.error.set(null);
    const mode = this.signingUp ? 'register' : 'login';
    let credentials;
    try {
      credentials = parseCredentials(this.form.getRawValue(), mode);
    } catch (error) {
      if (!this.usernameError() && !this.passwordError() && error instanceof Error) {
        this.error.set(error.message);
      }
      return;
    }

    const result = this.signingUp
      ? await this.session.register(credentials)
      : await this.session.login(credentials);
    if (!result.ok) {
      this.error.set(result.error.message);
      return;
    }
    this.form.controls.password.reset();
    await this.router.navigateByUrl(tripReturnUrl(this.router, this.returnUrl), {
      replaceUrl: true,
    });
  }
}
