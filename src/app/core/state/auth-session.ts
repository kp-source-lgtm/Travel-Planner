import { computed, inject, Injectable, signal } from '@angular/core';
import { AuthGateway } from '../data-access/auth-gateway';
import { Credentials, User, parseCredentials } from '../domain/account';
import { Result, failure } from '../domain/errors';
import { immutable } from '../domain/primitives';

export type AuthStatus = 'unknown' | 'signed-in' | 'signed-out';
interface AuthState {
  readonly status: AuthStatus;
  readonly user: User | null;
}
const SIGNED_OUT: AuthState = immutable({ status: 'signed-out', user: null });

/** App-wide sign-in state. Pages and guards read it; only this class talks to the gateway. */
@Injectable({ providedIn: 'root' })
export class AuthSession {
  private readonly gateway = inject(AuthGateway);
  private readonly state = signal<AuthState>(immutable({ status: 'unknown', user: null }));
  private readonly pendingState = signal(false);
  private restoring: Promise<void> | null = null;
  private generation = 0;
  readonly status = computed(() => this.state().status);
  readonly user = computed(() => this.state().user);
  readonly pending = this.pendingState.asReadonly();

  /** Resolves once the status is known. Safe to call repeatedly (guards call it on every route). */
  restore(): Promise<void> {
    if (this.status() !== 'unknown') return Promise.resolve();
    this.restoring ??= (async () => {
      const generation = this.generation;
      let next: AuthState = SIGNED_OUT;
      try {
        const user = await this.gateway.me();
        if (user) next = immutable({ status: 'signed-in', user });
      } catch {
        // An unreachable server is treated as signed out; the sign-in page reports the error.
      }
      if (generation === this.generation) this.state.set(next);
      this.restoring = null;
    })();
    return this.restoring;
  }

  register(credentials: Credentials): Promise<Result<User>> {
    return this.authenticate(() =>
      this.gateway.register(parseCredentials(credentials, 'register')),
    );
  }
  login(credentials: Credentials): Promise<Result<User>> {
    return this.authenticate(() => this.gateway.login(parseCredentials(credentials, 'login')));
  }

  async logout(): Promise<Result> {
    if (this.pending()) return busy();
    this.pendingState.set(true);
    try {
      await this.gateway.logout();
      this.generation++;
      this.state.set(SIGNED_OUT);
      return { ok: true, value: undefined };
    } catch (error) {
      return { ok: false, error: failure(error) };
    } finally {
      this.pendingState.set(false);
    }
  }

  /** The server reported the session as gone (401); forget the user without another request. */
  expire(): void {
    this.generation++;
    this.state.set(SIGNED_OUT);
  }

  private async authenticate(request: () => Promise<User>): Promise<Result<User>> {
    if (this.pending()) return busy();
    this.pendingState.set(true);
    try {
      const user = await request();
      this.generation++;
      this.state.set(immutable({ status: 'signed-in', user }));
      return { ok: true, value: user };
    } catch (error) {
      return { ok: false, error: failure(error) };
    } finally {
      this.pendingState.set(false);
    }
  }
}
function busy(): { ok: false; error: { code: 'busy'; message: string } } {
  return { ok: false, error: { code: 'busy', message: 'Please wait for the current request.' } };
}
