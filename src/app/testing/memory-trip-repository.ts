import { AppError } from '../core/domain/errors';
import { Trip } from '../core/domain/trip';
import { TripId } from '../core/domain/primitives';
import { StoredTrip, TripRepository, TripListing } from '../core/data-access/trip-repository';
import { tripSummary } from '../core/domain/trip-creation';
import { parseTrip } from '../core/domain/trip-validation';

export class MemoryTripRepository extends TripRepository {
  private readonly items = new Map<TripId, StoredTrip>();
  override async list(): Promise<TripListing> {
    return {
      trips: [...this.items.values()]
        .map((item) => ({ ...tripSummary(item.trip), revision: item.revision }))
        .sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id)),
      unreadableCount: 0,
    };
  }
  override async load(id: TripId): Promise<StoredTrip | null> {
    return this.items.get(id) ?? null;
  }
  override async save(trip: Trip, expectedRevision: number | null): Promise<StoredTrip> {
    const current = this.items.get(trip.id);
    if ((current?.revision ?? null) !== expectedRevision)
      throw new AppError('conflict', 'Reload the trip before saving.');
    const stored = { trip: parseTrip(trip), revision: (current?.revision ?? 0) + 1 };
    this.items.set(trip.id, stored);
    return stored;
  }
  override async delete(id: TripId, expectedRevision?: number): Promise<void> {
    const current = this.items.get(id);
    if (!current) throw new AppError('not-found', 'Trip not found.');
    if (expectedRevision !== undefined && current.revision !== expectedRevision) {
      throw new AppError('conflict', 'Reload the trip before deleting.');
    }
    this.items.delete(id);
  }
}
