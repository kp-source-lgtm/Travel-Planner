import { Injectable, InjectionToken, inject, signal } from '@angular/core';
import { TripRepository, TripListing } from '../data-access/trip-repository';
import { CreateTripInput, createTrip } from '../domain/trip-creation';
import { AppError, Failure, Result, failure } from '../domain/errors';
import { TripId, immutable, tripId } from '../domain/primitives';

export const TRIP_ID_FACTORY = new InjectionToken<() => TripId>('TRIP_ID_FACTORY', {
  providedIn: 'root',
  factory: () => () => tripId(crypto.randomUUID()),
});
const STALE_LISTING = 'This trip changed since the list loaded. Check it and delete again.';

type CatalogState =
  | { readonly status: 'idle' | 'loading' }
  | { readonly status: 'ready'; readonly listing: TripListing }
  | { readonly status: 'error'; readonly error: Failure };

@Injectable()
export class TripCatalog {
  private readonly repository = inject(TripRepository);
  private readonly newId = inject(TRIP_ID_FACTORY);
  private readonly catalogState = signal<CatalogState>({ status: 'idle' });
  private readonly creatingState = signal(false);
  private readonly deletingState = signal<TripId | null>(null);
  private generation = 0;
  readonly state = this.catalogState.asReadonly();
  readonly creating = this.creatingState.asReadonly();
  readonly deleting = this.deletingState.asReadonly();

  async load(): Promise<void> {
    const generation = ++this.generation;
    this.catalogState.set({ status: 'loading' });
    try {
      const listing = await this.repository.list();
      if (generation === this.generation) this.catalogState.set({ status: 'ready', listing });
    } catch (error) {
      if (generation === this.generation)
        this.catalogState.set({ status: 'error', error: failure(error) });
    }
  }
  async create(input: CreateTripInput): Promise<Result<TripId>> {
    if (this.creating())
      return { ok: false, error: { code: 'busy', message: 'A trip is already being created.' } };
    this.creatingState.set(true);
    try {
      const trip = createTrip(this.newId(), input);
      const saved = await this.repository.save(trip, null);
      return { ok: true, value: saved.trip.id };
    } catch (error) {
      return { ok: false, error: failure(error) };
    } finally {
      this.creatingState.set(false);
    }
  }
  async remove(id: TripId): Promise<Result> {
    if (this.creating() || this.deleting() !== null) {
      return {
        ok: false,
        error: { code: 'busy', message: 'Wait for the current trip operation to finish.' },
      };
    }
    const generation = this.generation;
    const current = this.catalogState();
    const entry =
      current.status === 'ready' ? current.listing.trips.find((trip) => trip.id === id) : undefined;
    this.deletingState.set(id);
    try {
      // The listed revision makes the delete fail if the trip changed since the list loaded.
      if (!entry) throw new AppError('conflict', STALE_LISTING);
      await this.repository.delete(id, entry.revision);
      const current = this.catalogState();
      if (generation === this.generation && current.status === 'ready') {
        this.catalogState.set({
          status: 'ready',
          listing: immutable({
            ...current.listing,
            trips: current.listing.trips.filter((trip) => trip.id !== id),
          }),
        });
      }
      return { ok: true, value: undefined };
    } catch (error) {
      const issue = failure(error);
      if (issue.code !== 'conflict' && issue.code !== 'not-found')
        return { ok: false, error: issue };
      // Another tab changed or removed the trip: show the current list before asking again.
      this.deletingState.set(null);
      await this.load();
      return {
        ok: false,
        error: issue.code === 'conflict' ? { code: 'conflict', message: STALE_LISTING } : issue,
      };
    } finally {
      this.deletingState.set(null);
    }
  }
}
