import { signedInAuthProvider } from './testing/signed-in-auth';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from './app.routes';
import { TripPage } from './features/trips/trip-page/trip-page';
import { TripRepository } from './core/data-access/trip-repository';
import { MemoryTripRepository } from './testing/memory-trip-repository';
import { TRIP_SEED } from './core/state/trip-store';
import { createDemoTrip } from './core/data/demo-trip';

describe('Routed trip page', () => {
  let repository: MemoryTripRepository;
  beforeEach(() => {
    repository = new MemoryTripRepository();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        signedInAuthProvider,
        { provide: TripRepository, useValue: repository },
        {
          provide: TRIP_SEED,
          useValue: (id: string) => (id === 'tokyo-demo' ? createDemoTrip() : null),
        },
      ],
    });
  });

  async function open() {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/trips/tokyo-demo', TripPage);
    await harness.fixture.whenStable();
    return { harness, page, element: harness.routeNativeElement! };
  }
  function enter(element: HTMLElement, selector: string, value: string) {
    const input = element.querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function submit(element: HTMLElement) {
    element
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  }

  it('adds, edits and deletes through the UI and persists the resulting budget', async () => {
    const { harness, element } = await open();
    expect(element.querySelector('h1')?.textContent).toContain('Five days in Tokyo');
    element.querySelectorAll<HTMLButtonElement>('nav button')[4]!.click();
    await harness.fixture.whenStable();
    element.querySelector<HTMLButtonElement>('.activity-toggle')!.click();
    await harness.fixture.whenStable();
    enter(element, '#activity-title', 'Coffee');
    enter(element, '#activity-time', '10:00');
    enter(element, '#activity-cost', '600');
    submit(element);
    await harness.fixture.whenStable();
    expect(element.querySelector('.activity')?.textContent).toContain('Coffee');
    expect(element.querySelector('.budget')?.textContent).toContain('34,600');
    expect((await repository.load(createDemoTrip().id))?.trip.activities).toHaveLength(8);
    element.querySelector<HTMLButtonElement>('[aria-label="Edit Coffee"]')!.click();
    await harness.fixture.whenStable();
    enter(element, '#activity-cost', '900');
    submit(element);
    await harness.fixture.whenStable();
    expect(element.querySelector('.budget')?.textContent).toContain('34,300');
    element.querySelector<HTMLButtonElement>('[aria-label="Delete Coffee"]')!.click();
    await harness.fixture.whenStable();
    element.querySelector<HTMLButtonElement>('.confirmation button')!.click();
    await harness.fixture.whenStable();
    expect(element.querySelector('.empty')?.textContent).toContain('No activities');
    expect(element.querySelector('.budget')?.textContent).toContain('35,200');
  });

  it('asks before discarding a draft when switching days', async () => {
    const { harness, element, page } = await open();
    element.querySelector<HTMLButtonElement>('.activity-toggle')!.click();
    await harness.fixture.whenStable();
    enter(element, '#activity-title', 'Unfinished draft');
    await harness.fixture.whenStable();
    expect(page.dirty()).toBe(true);
    element.querySelectorAll<HTMLButtonElement>('nav button')[1]!.click();
    await harness.fixture.whenStable();
    expect(page.store.selectedDayId()).toBe('day-1');
    expect(element.querySelector('.confirmation')?.textContent).toContain('unsaved');
    element.querySelectorAll<HTMLButtonElement>('.confirmation button')[1]!.click();
    await harness.fixture.whenStable();
    expect(element.querySelector<HTMLInputElement>('#activity-title')!.value).toBe(
      'Unfinished draft',
    );
    element.querySelectorAll<HTMLButtonElement>('nav button')[1]!.click();
    await harness.fixture.whenStable();
    element.querySelector<HTMLButtonElement>('.confirmation button')!.click();
    await harness.fixture.whenStable();
    expect(page.store.selectedDayId()).toBe('day-2');
    expect(element.querySelector<HTMLInputElement>('#activity-title')!.value).toBe('');
  });

  it('renders missing trips as errors without replacing them with the demo', async () => {
    const harness = await RouterTestingHarness.create('/trips/missing');
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement?.querySelector('[role="alert"]')?.textContent).toContain(
      'Trip not found',
    );
    expect(harness.routeNativeElement?.querySelector('form')).toBeNull();
  });

  it('reorders mapped stops and persists per-leg travel mode changes', async () => {
    const { harness, element } = await open();
    const stopPins = () =>
      [...element.querySelectorAll('.stop-pin')].map((pin) => pin.textContent?.trim());
    expect(stopPins()).toEqual(['1', '2', '3']);

    const legSelect = element.querySelector<HTMLSelectElement>(
      '[aria-label="Travel mode after Visit Senso-ji Temple"]',
    )!;
    expect(legSelect.value).toBe('walking');
    legSelect.value = 'transit';
    legSelect.dispatchEvent(new Event('change', { bubbles: true }));
    await harness.fixture.whenStable();

    const savedAfterMode = await repository.load(createDemoTrip().id);
    expect(savedAfterMode?.trip.activities.find((a) => a.id === 'temple')?.travelMode).toBe(
      'transit',
    );

    element
      .querySelector<HTMLButtonElement>('[aria-label="Move Ramen in Asakusa earlier"]')!
      .click();
    await harness.fixture.whenStable();

    const titles = [...element.querySelectorAll('.activity h3')].map((h) => h.textContent?.trim());
    expect(titles[0]).toBe('Ramen in Asakusa');
    expect(titles[1]).toBe('Visit Senso-ji Temple');

    element.querySelector<HTMLButtonElement>('.danger-outline')!.click();
    await harness.fixture.whenStable();
    expect(element.querySelector('.confirmation')?.textContent).toContain(
      'Delete “Five days in Tokyo”?',
    );
    element.querySelector<HTMLButtonElement>('.confirmation button')!.click();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/trips');
    expect(await repository.load(createDemoTrip().id)).toBeNull();
  });
});
