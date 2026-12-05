import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthGateway } from './auth-gateway';
import { TRIP_REQUEST_TIMEOUT } from './http-request';
import { HttpAuthGateway } from './http-auth-gateway';

describe('HttpAuthGateway', () => {
  const user = { id: 'abc-1', username: 'traveler' };
  const credentials = { username: user.username, password: 'a long password' };
  let gateway: AuthGateway;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: TRIP_REQUEST_TIMEOUT, useValue: 100 },
        { provide: AuthGateway, useClass: HttpAuthGateway },
      ],
    });
    gateway = TestBed.inject(AuthGateway);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it.each(['register', 'login'] as const)('posts %s and decodes the user', async (action) => {
    const result = gateway[action](credentials);
    const request = http.expectOne({ method: 'POST', url: '/api/auth/' + action });
    expect(request.request.body).toEqual(credentials);
    request.flush({ user });
    await expect(result).resolves.toEqual(user);
  });

  it('decodes the current user, handles signed-out responses, and posts logout', async () => {
    const current = gateway.me();
    http.expectOne({ method: 'GET', url: '/api/auth/me' }).flush({ user });
    await expect(current).resolves.toEqual(user);

    const signedOut = gateway.me();
    http.expectOne('/api/auth/me').flush(null, { status: 401, statusText: 'Unauthorized' });
    await expect(signedOut).resolves.toBeNull();

    const logout = gateway.logout();
    http
      .expectOne({ method: 'POST', url: '/api/auth/logout' })
      .flush(null, { status: 204, statusText: 'No Content' });
    await expect(logout).resolves.toBeUndefined();
  });

  it('maps 403 to a consistent refusal message', async () => {
    const login = gateway.login(credentials);
    http
      .expectOne('/api/auth/login')
      .flush(
        { code: 'forbidden-host', message: 'Internal policy detail' },
        { status: 403, statusText: 'Forbidden' },
      );
    await expect(login).rejects.toMatchObject({
      code: 'storage',
      message: 'The trip server refused this request.',
    });
  });

  it('times out session restoration and cancels the unanswered request', async () => {
    vi.useFakeTimers();
    try {
      const current = gateway.me();
      const request = http.expectOne('/api/auth/me');
      const result = expect(current).rejects.toMatchObject({
        code: 'storage',
        message: 'The trip server took too long to respond. Check that it is running and retry.',
      });
      await vi.advanceTimersByTimeAsync(100);
      await result;
      expect(request.cancelled).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('rejects a malformed user response', async () => {
    const login = gateway.login(credentials);
    http.expectOne('/api/auth/login').flush({ user: { id: null, username: 'traveler' } });
    await expect(login).rejects.toMatchObject({ code: 'storage' });
  });

  it.each([
    [400, 'validation'],
    [401, 'validation'],
    [409, 'conflict'],
    [429, 'busy'],
  ])('maps account status %s to %s', async (status, code) => {
    const login = gateway.login(credentials);
    http
      .expectOne('/api/auth/login')
      .flush({ code: 'account-error', message: 'Please retry.' }, { status, statusText: 'Error' });
    await expect(login).rejects.toMatchObject({ code, message: 'Please retry.' });
  });
});
