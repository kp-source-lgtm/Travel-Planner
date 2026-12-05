import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { firstValueFrom } from 'rxjs';
import { routes } from './app.routes';
import { tripReturnUrl, tripSessionInterceptor } from './auth-navigation';
import { AuthGateway } from './core/data-access/auth-gateway';
import { TripRepository } from './core/data-access/trip-repository';
import { createDemoTrip } from './core/data/demo-trip';
import { AuthSession } from './core/state/auth-session';
import { MemoryTripRepository } from './testing/memory-trip-repository';

describe('account routing', () => {
  const user = { id: 'user-1', username: 'wanderer' };
  const gateway = { me: vi.fn(), login: vi.fn(), register: vi.fn() };

  beforeEach(() => {
    gateway.me.mockReset().mockResolvedValue(null);
    gateway.login.mockReset().mockResolvedValue(user);
    gateway.register.mockReset().mockResolvedValue(user);
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideHttpClient(withInterceptors([tripSessionInterceptor])),
        provideHttpClientTesting(),
        { provide: AuthGateway, useValue: gateway },
        { provide: TripRepository, useValue: new MemoryTripRepository() },
      ],
    });
  });

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  function enter(page: HTMLElement, selector: string, value: string) {
    const input = page.querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function submit(page: HTMLElement) {
    page
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  }

  it('returns a signed-out visitor to the original trip destination after signing in', async () => {
    const router = TestBed.inject(Router);
    const harness = await RouterTestingHarness.create('/trips/new');
    expect(router.url).toBe('/sign-in?returnUrl=%2Ftrips%2Fnew');

    const page = harness.routeNativeElement!;
    expect(page.querySelector('#password')?.getAttribute('autocomplete')).toBe('current-password');
    enter(page, '#username', 'wanderer');
    enter(page, '#password', 'a valid password');
    submit(page);

    await harness.fixture.whenStable();
    expect(gateway.login).toHaveBeenCalledWith({
      username: 'wanderer',
      password: 'a valid password',
    });
    expect(router.url).toBe('/trips/new');
    expect(TestBed.inject(AuthSession).user()).toEqual(user);
  });

  it('validates sign-up and returns authenticated users to their catalog', async () => {
    const router = TestBed.inject(Router);
    const harness = await RouterTestingHarness.create('/sign-up');
    const page = harness.routeNativeElement!;
    expect(page.querySelector('h1')?.textContent).toContain('Create an account');
    expect(page.querySelector('#password')?.getAttribute('autocomplete')).toBe('new-password');

    enter(page, '#username', 'wanderer');
    enter(page, '#password', 'short');
    submit(page);
    harness.detectChanges();
    expect(page.querySelector('#password-error')?.textContent).toContain('at least 10');
    expect(gateway.register).not.toHaveBeenCalled();

    enter(page, '#password', 'a valid password');
    submit(page);
    await harness.fixture.whenStable();
    expect(gateway.register).toHaveBeenCalledOnce();
    expect(router.url).toBe('/trips');
    await harness.navigateByUrl('/sign-in');
    expect(router.url).toBe('/trips');
  });

  it('handles protected 401s and ignores an auth endpoint 401', async () => {
    gateway.me.mockResolvedValue(user);
    const harness = await RouterTestingHarness.create('/trips');
    const router = TestBed.inject(Router);
    const http = TestBed.inject(HttpClient);
    const requests = TestBed.inject(HttpTestingController);

    const badPassword = firstValueFrom(http.post('/api/auth/login', {})).catch(
      (error: unknown) => error,
    );
    const loginRequest = requests.expectOne('/api/auth/login');
    expect(loginRequest.request.headers.has('X-Expected-User')).toBe(false);
    loginRequest.flush(null, { status: 401, statusText: 'Unauthorized' });
    await badPassword;
    expect(TestBed.inject(AuthSession).user()).toEqual(user);

    const trip = firstValueFrom(http.get('/api/trips')).catch((error: unknown) => error);
    const tripRequest = requests.expectOne('/api/trips');
    expect(tripRequest.request.headers.get('X-Expected-User')).toBe(user.id);
    tripRequest.flush(null, { status: 401, statusText: 'Unauthorized' });
    await trip;
    await harness.fixture.whenStable();
    expect(TestBed.inject(AuthSession).status()).toBe('signed-out');
    expect(router.url).toBe('/sign-in?returnUrl=%2Ftrips');
  });

  it('respects the draft warning when session expiry tries to leave a trip', async () => {
    gateway.me.mockResolvedValue(user);
    await TestBed.inject(TripRepository).save(createDemoTrip(), null);
    const harness = await RouterTestingHarness.create('/trips/tokyo-demo');
    const page = harness.routeNativeElement!;
    page.querySelector<HTMLButtonElement>('.activity-toggle')!.click();
    await harness.fixture.whenStable();
    enter(page, '#activity-title', 'Keep this draft');
    await harness.fixture.whenStable();

    const confirmation = vi.spyOn(globalThis, 'confirm').mockReturnValue(false);
    try {
      const pending = firstValueFrom(TestBed.inject(HttpClient).get('/api/trips/tokyo-demo')).catch(
        (error: unknown) => error,
      );
      TestBed.inject(HttpTestingController)
        .expectOne('/api/trips/tokyo-demo')
        .flush(null, { status: 401, statusText: 'Unauthorized' });
      await pending;
      await harness.fixture.whenStable();
      expect(confirmation).toHaveBeenCalledWith(
        expect.stringContaining('unsaved activity changes'),
      );
      expect(TestBed.inject(Router).url).toBe('/trips/tokyo-demo');
      expect(page.querySelector<HTMLInputElement>('#activity-title')?.value).toBe(
        'Keep this draft',
      );
      expect(TestBed.inject(AuthSession).status()).toBe('signed-out');
    } finally {
      confirmation.mockRestore();
    }
  });

  it('limits return URLs to supported trip routes', () => {
    const router = TestBed.inject(Router);
    for (const url of [
      '//example.com/trips',
      '/sign-up',
      '/trips-other',
      '/trips/%2F%2Fevil',
      '/trips/../sign-in',
      '/trips/(aux:sign-in)',
      '/trips;debug=true',
    ]) {
      expect(router.serializeUrl(tripReturnUrl(router, url))).toBe('/trips');
    }
    expect(
      router.serializeUrl(tripReturnUrl(router, '/trips/tokyo-demo?day=2#activity-form')),
    ).toBe('/trips/tokyo-demo?day=2#activity-form');
  });
});
