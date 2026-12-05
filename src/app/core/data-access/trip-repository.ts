import { Trip } from '../domain/trip';
import { TripId } from '../domain/primitives';
import { CatalogEntry } from '../domain/trip-creation';

export interface TripListing {
  readonly trips: readonly CatalogEntry[];
  readonly unreadableCount: number;
}

export interface StoredTrip {
  readonly trip: Trip;
  readonly revision: number;
}
/** The backend adapter must enforce expectedRevision atomically (e.g. ETag/If-Match). */
export abstract class TripRepository {
  abstract list(): Promise<TripListing>;
  abstract load(id: TripId): Promise<StoredTrip | null>;
  abstract save(trip: Trip, expectedRevision: number | null): Promise<StoredTrip>;
  abstract delete(id: TripId, expectedRevision?: number): Promise<void>;
}
