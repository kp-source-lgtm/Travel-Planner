import { TestBed } from '@angular/core/testing';
import { AuthGateway } from '../data-access/auth-gateway';
import { Credentials, User } from '../domain/account';
import { AppError } from '../domain/errors';
import { AuthSession } from './auth-session';

class FakeGateway extends AuthGateway {
  current: User | null = null;
  calls: string[] = [];
  failNext: AppError | null = null;
  private check(): void {
    const error = this.failNext;
    this.failNext = null;
    if (error) throw error;
  }
  override async me(): Promise<User | null> {
    this.calls.push('me');
    this.check();
    return this.current;
  }
  override async register(credentials: Credentials): Promise<User> {
    this.calls.push('register:' + credentials.username);
    this.check();
    return (this.current = { id: 'u1', username: credentials.username });
  }
  override async login(credentials: Credentials): Promise<User> {
    this.calls.push('login:' + credentials.username);
    this.check();
    return (this.current = { id: 'u1', username: credentials.username });
  }
  override async logout(): Promise<void> {
    this.calls.push('logout');
    this.check();
    this.current = null;
  }
}

describe('AuthSession', () => {
  let gateway: FakeGateway;
  let session: AuthSession;
  beforeEach(() => {
    gateway = new FakeGateway();
    TestBed.configureTestingModule({ providers: [{ provide: AuthGateway, useValue: gateway }] });
    session = TestBed.inject(AuthSession);
  });

  it('restores an existing session once, even when asked concurrently', async () => {
    gateway.current = { id: 'u1', username: 'amy' };
    expect(session.status()).toBe('unknown');
    await Promise.all([session.restore(), session.restore()]);
    await session.restore();
    expect(session.status()).toBe('signed-in');
    expect(session.user()?.username).toBe('amy');
    expect(gateway.calls).toEqual(['me']);
  });

  it('treats a missing session or an unreachable server as signed out', async () => {
    await session.restore();
    expect(session.status()).toBe('signed-out');
    const other = TestBed.runInInjectionContext(() => new AuthSession());
    gateway.failNext = new AppError('storage', 'Down.');
    await other.restore();
    expect(other.status()).toBe('signed-out');
  });

  it('registers and signs in with validated credentials', async () => {
    const result = await session.register({ username: ' amy ', password: 'correct horse' });
    expect(result).toEqual({ ok: true, value: { id: 'u1', username: 'amy' } });
    expect(session.status()).toBe('signed-in');
    expect(Object.isFrozen(session.user())).toBe(true);
    expect(gateway.calls).toEqual(['register:amy']);
  });

  it('rejects invalid registrations before calling the server', async () => {
    const result = await session.register({ username: 'amy', password: 'short' });
    expect(result).toMatchObject({ ok: false, error: { code: 'validation' } });
    expect(gateway.calls).toEqual([]);
    expect(session.pending()).toBe(false);
  });

  it('reports failed sign-ins without changing the state', async () => {
    await session.restore();
    gateway.failNext = new AppError('validation', 'Wrong username or password.');
    const result = await session.login({ username: 'amy', password: 'whatever' });
    expect(result).toEqual({
      ok: false,
      error: { code: 'validation', message: 'Wrong username or password.' },
    });
    expect(session.status()).toBe('signed-out');
  });

  it('rejects overlapping requests', async () => {
    const first = session.login({ username: 'amy', password: 'whatever' });
    expect(await session.login({ username: 'amy', password: 'whatever' })).toMatchObject({
      ok: false,
      error: { code: 'busy' },
    });
    expect((await first).ok).toBe(true);
  });

  it('signs out, keeping the session when the server refuses', async () => {
    await session.login({ username: 'amy', password: 'whatever' });
    gateway.failNext = new AppError('storage', 'Down.');
    expect((await session.logout()).ok).toBe(false);
    expect(session.status()).toBe('signed-in');
    expect((await session.logout()).ok).toBe(true);
    expect(session.status()).toBe('signed-out');
  });

  it('expires without a request and ignores a restore that finishes afterwards', async () => {
    gateway.current = { id: 'u1', username: 'amy' };
    const restoring = session.restore();
    session.expire();
    await restoring;
    expect(session.status()).toBe('signed-out');
  });
});
