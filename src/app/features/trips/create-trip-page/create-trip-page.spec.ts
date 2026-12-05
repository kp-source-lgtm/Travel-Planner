import { signedInAuthProvider } from '../../../testing/signed-in-auth';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../../app.routes';
import { TripRepository } from '../../../core/data-access/trip-repository';
import { LocalTripRepository, TRIP_STORAGE } from '../../../core/data-access/local-trip-repository';
import { TRIP_ID_FACTORY } from '../../../core/state/trip-catalog';
import { tripId } from '../../../core/domain/primitives';

describe('custom trip workflow with persistent storage', () => {
  it('creates a trip through the form, survives a fresh app instance, and appears in My trips', async () => {
    const data = new Map<string, string>();
    const configure = () =>
      TestBed.configureTestingModule({
        providers: [
          provideRouter(routes),
          signedInAuthProvider,
          { provide: TripRepository, useClass: LocalTripRepository },
          { provide: TRIP_ID_FACTORY, useValue: () => tripId('rome-holiday') },
          {
            provide: TRIP_STORAGE,
            useValue: {
              keys: () => [...data.keys()],
              getItem: (key: string) => data.get(key) ?? null,
              setItem: (key: string, value: string) => {
                data.set(key, value);
              },
              removeItem: (key: string) => {
                data.delete(key);
              },
            },
          },
        ],
      });
    configure();
    let harness = await RouterTestingHarness.create('/trips/new');
    await harness.fixture.whenStable();
    const element = harness.routeNativeElement!;
    const enter = (selector: string, value: string, event = 'input') => {
      const input = element.querySelector<HTMLInputElement>(selector)!;
      input.value = value;
      input.dispatchEvent(new Event(event, { bubbles: true }));
    };
    enter('#trip-title', 'Rome holiday');
    enter('#trip-destination', 'Rome, Italy');
    enter('#trip-start', '2027-04-01');
    enter('#trip-end', '2027-04-03');
    enter('#trip-currency', 'EUR', 'change');
    enter('#trip-budget', '1500');
    enter('#trip-time-zone', 'Europe/Rome');
    element
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/trips/rome-holiday');
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain('Rome holiday');
    expect(harness.routeNativeElement?.querySelectorAll('nav button')).toHaveLength(3);
    expect(harness.routeNativeElement?.querySelectorAll('.activity')).toHaveLength(0);
    expect(harness.routeNativeElement?.querySelector('.budget')?.textContent).toContain('1,500.00');

    harness.fixture.destroy();
    TestBed.resetTestingModule();
    configure();
    harness = await RouterTestingHarness.create('/trips/rome-holiday');
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain('Rome holiday');
    await harness.navigateByUrl('/trips');
    await harness.fixture.whenStable();
    expect(
      harness.routeNativeElement?.querySelector('[href="/trips/rome-holiday"]')?.textContent,
    ).toContain('Rome holiday');
    expect(data.has('travel-planner:trip:tokyo-demo')).toBe(false);

    harness.routeNativeElement
      ?.querySelector<HTMLButtonElement>('[aria-label="Delete Rome holiday"]')
      ?.click();
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement?.querySelector('.confirmation')?.textContent).toContain(
      'Delete “Rome holiday”?',
    );
    harness.routeNativeElement
      ?.querySelector<HTMLButtonElement>('.confirmation .danger-btn')
      ?.click();
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement?.querySelector('[href="/trips/rome-holiday"]')).toBeNull();
    expect(data.has('travel-planner:trip:rome-holiday')).toBe(false);
  });
});
