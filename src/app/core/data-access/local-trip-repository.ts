import { inject, Injectable, InjectionToken } from '@angular/core';
import { AppError } from '../domain/errors';
import { Trip } from '../domain/trip';
import { TripId, tripId, immutable } from '../domain/primitives';
import { TripSummary, tripSummary } from '../domain/trip-creation';
import { parseTrip, record } from '../domain/trip-validation';
import { StoredTrip, TripRepository, TripListing } from './trip-repository';

export interface StoragePort {
  keys(): readonly string[];
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
export const TRIP_STORAGE = new InjectionToken<StoragePort>('TRIP_STORAGE', {
  providedIn: 'root',
  factory: () => ({
    keys: () =>
      Array.from({ length: globalThis.localStorage.length }, (_, index) =>
        globalThis.localStorage.key(index),
      ).filter((key): key is string => key !== null),
    getItem: (key) => globalThis.localStorage.getItem(key),
    setItem: (key, value) => globalThis.localStorage.setItem(key, value),
    removeItem: (key) => globalThis.localStorage.removeItem(key),
  }),
});
export const storageKey = (id: TripId): string => 'travel-planner:trip:' + id;

export const CURRENT_SCHEMA_VERSION = 2;

/** Add explicit migrations here when the stored shape changes. Never guess newer schemas. */
export function decodeStoredTrip(raw: string): StoredTrip {
  try {
    const envelope = record(JSON.parse(raw) as unknown);
    const version = envelope['schemaVersion'];
    if (version !== 1 && version !== CURRENT_SCHEMA_VERSION) {
      throw new AppError(
        'unsupported-version',
        'This saved trip uses an unsupported version. Its data has been preserved.',
      );
    }
    const revision = envelope['revision'];
    if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 1)
      throw new Error('Invalid revision');
    // v1 -> v2 is an additive schema evolution (optional placeId and travelMode fields).
    return Object.freeze({ trip: parseTrip(envelope['trip']), revision });
  } catch (error) {
    if (error instanceof AppError && error.code === 'unsupported-version') throw error;
    throw new AppError(
      'storage',
      'Saved trip data is invalid. It has been preserved; restore a valid copy before retrying.',
    );
  }
}

@Injectable()
export class LocalTripRepository extends TripRepository {
  private readonly storage = inject(TRIP_STORAGE);

  override async list(): Promise<TripListing> {
    let keys: readonly string[];
    try {
      keys = this.storage.keys();
    } catch {
      throw new AppError(
        'storage',
        'Browser storage is unavailable. Allow site storage and retry.',
      );
    }
    const trips: TripSummary[] = [];
    let unreadableCount = 0;
    const prefix = 'travel-planner:trip:';
    for (const key of keys) {
      if (!key.startsWith(prefix)) continue;
      try {
        const stored = await this.load(tripId(key.slice(prefix.length)));
        if (stored) trips.push(tripSummary(stored.trip));
      } catch {
        unreadableCount++;
      }
    }
    trips.sort(
      (left, right) => left.title.localeCompare(right.title) || left.id.localeCompare(right.id),
    );
    return immutable({ trips, unreadableCount });
  }

  override async load(id: TripId): Promise<StoredTrip | null> {
    try {
      const raw = this.storage.getItem(storageKey(id));
      if (raw === null) return null;
      const stored = decodeStoredTrip(raw);
      if (stored.trip.id !== id)
        throw new AppError('storage', 'Saved trip identity does not match its storage key.');
      return stored;
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(
        'storage',
        'Browser storage is unavailable. Allow site storage and retry.',
      );
    }
  }

  override async save(trip: Trip, expectedRevision: number | null): Promise<StoredTrip> {
    // Validate at the persistence boundary even if an external caller bypassed the store.
    const validated = parseTrip(trip);
    const write = (): StoredTrip => {
      try {
        const raw = this.storage.getItem(storageKey(validated.id));
        const current = raw === null ? null : decodeStoredTrip(raw);
        if (current && current.trip.id !== validated.id)
          throw new AppError('storage', 'Saved trip identity does not match its storage key.');
        if ((current?.revision ?? null) !== expectedRevision) {
          throw new AppError(
            'conflict',
            'This trip changed elsewhere. Reload it before saving again.',
          );
        }
        const revision = (current?.revision ?? 0) + 1;
        if (!Number.isSafeInteger(revision))
          throw new AppError('storage', 'Saved revision limit exceeded.');
        this.storage.setItem(
          storageKey(validated.id),
          JSON.stringify({ schemaVersion: CURRENT_SCHEMA_VERSION, revision, trip: validated }),
        );
        return { trip: validated, revision };
      } catch (error) {
        if (error instanceof AppError) throw error;
        throw new AppError(
          'storage',
          'Could not save the trip. Browser storage may be full or unavailable.',
        );
      }
    };
    // Web Locks serialize writers across tabs where available; revision checks also detect stale writers.
    const locks = globalThis.navigator?.locks;
    return locks ? locks.request(storageKey(validated.id), write) : write();
  }

  override async delete(id: TripId, expectedRevision?: number): Promise<void> {
    const validId = tripId(id);
    const remove = (): void => {
      try {
        const key = storageKey(validId);
        const raw = this.storage.getItem(key);
        if (raw === null) {
          throw new AppError('not-found', 'Trip not found.');
        }
        const current = decodeStoredTrip(raw);
        if (current.trip.id !== validId) {
          throw new AppError('storage', 'Saved trip identity does not match its storage key.');
        }
        if (expectedRevision !== undefined && current.revision !== expectedRevision) {
          throw new AppError(
            'conflict',
            'This trip changed elsewhere. Reload it before deleting.',
          );
        }
        this.storage.removeItem(key);
      } catch (error) {
        if (error instanceof AppError) throw error;
        throw new AppError(
          'storage',
          'Could not delete the trip. Browser storage may be unavailable.',
        );
      }
    };
    const locks = globalThis.navigator?.locks;
    if (locks) {
      await locks.request(storageKey(validId), remove);
    } else {
      remove();
    }
  }
}
