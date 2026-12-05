import { Injectable, InjectionToken, inject, signal } from '@angular/core';
import { TripRepository, TripListing } from '../data-access/trip-repository';
import { CreateTripInput, createTrip } from '../domain/trip-creation';
import { Failure, Result, failure } from '../domain/errors';
import { TripId, immutable, tripId } from '../domain/primitives';

export const TRIP_ID_FACTORY = new InjectionToken<() => TripId>('TRIP_ID_FACTORY', {
  providedIn: 'root',
  factory: () => () => tripId(crypto.randomUUID()),
});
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
    this.deletingState.set(id);
    try {
      await this.repository.delete(id);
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
      return { ok: false, error: failure(error) };
    } finally {
      this.deletingState.set(null);
    }
  }
}
