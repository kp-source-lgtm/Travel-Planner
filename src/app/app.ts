import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterOutlet, RouterLink } from '@angular/router';
import { AuthSession } from './core/state/auth-session';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink],
  templateUrl: './app.html',
  styleUrl: './app.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  private readonly router = inject(Router);
  readonly session = inject(AuthSession);
  readonly signOutError = signal<string | null>(null);

  get currentTripUrl(): string | null {
    return /^\/trips(?:\/|\?|#|$)/.test(this.router.url) ? this.router.url : null;
  }

  async signOut(): Promise<void> {
    this.signOutError.set(null);
    const result = await this.session.logout();
    if (!result.ok) {
      this.signOutError.set(result.error.message);
      return;
    }
    await this.router.navigate(['/sign-in'], { replaceUrl: true });
  }
}
