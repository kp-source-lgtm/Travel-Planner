import { DatabaseSync, StatementSync } from 'node:sqlite';
import { AppError } from '../../src/app/core/domain/errors';
import { TripId, immutable, tripId } from '../../src/app/core/domain/primitives';
import { Activity, Trip } from '../../src/app/core/domain/trip';
import { CatalogEntry } from '../../src/app/core/domain/trip-creation';
import { parseTrip } from '../../src/app/core/domain/trip-validation';

export interface StoredTrip {
  readonly trip: Trip;
  readonly revision: number;
}
export interface TripListing {
  readonly trips: readonly CatalogEntry[];
  readonly unreadableCount: number;
}
type Row = Record<string, unknown>;

const CONFLICT = 'This trip changed elsewhere. Reload it before saving again.';

/**
 * Every method is scoped to one owner: another owner's trip behaves exactly like a missing one.
 * All writes run in BEGIN IMMEDIATE transactions; nothing may await between BEGIN and COMMIT.
 */
export class SqliteTripStore {
  private readonly statements: Record<
    | 'list'
    | 'revision'
    | 'trip'
    | 'days'
    | 'activities'
    | 'insertTrip'
    | 'updateTrip'
    | 'deleteTrip'
    | 'deleteDays'
    | 'deleteActivities'
    | 'insertDay'
    | 'insertActivity',
    StatementSync
  >;

  constructor(private readonly db: DatabaseSync) {
    const prepare = (sql: string) => db.prepare(sql);
    this.statements = {
      list: prepare(`
        SELECT t.id, t.title, t.destination, MIN(d.date) AS startDate, MAX(d.date) AS endDate,
               COUNT(d.id) AS dayCount, t.revision
        FROM trips t
        LEFT JOIN itinerary_days d ON d.owner_id = t.owner_id AND d.trip_id = t.id
        WHERE t.owner_id = ?
        GROUP BY t.id`),
      revision: prepare('SELECT revision FROM trips WHERE owner_id = ? AND id = ?'),
      trip: prepare(
        'SELECT id, title, destination, time_zone, currency, budget_minor, revision FROM trips WHERE owner_id = ? AND id = ?',
      ),
      days: prepare(
        'SELECT id, date, title FROM itinerary_days WHERE owner_id = ? AND trip_id = ? ORDER BY date',
      ),
      activities: prepare(`
        SELECT a.* FROM activities a
        JOIN itinerary_days d
          ON d.owner_id = a.owner_id AND d.trip_id = a.trip_id AND d.id = a.day_id
        WHERE a.owner_id = ? AND a.trip_id = ? ORDER BY d.date, a.position`),
      insertTrip: prepare(`
        INSERT INTO trips (owner_id, id, title, destination, time_zone, currency, budget_minor,
                           revision, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`),
      updateTrip: prepare(`
        UPDATE trips SET title = ?, destination = ?, time_zone = ?, currency = ?, budget_minor = ?,
                         revision = revision + 1, updated_at = ?
        WHERE owner_id = ? AND id = ? AND revision = ?`),
      deleteTrip: prepare('DELETE FROM trips WHERE owner_id = ? AND id = ?'),
      deleteDays: prepare('DELETE FROM itinerary_days WHERE owner_id = ? AND trip_id = ?'),
      deleteActivities: prepare('DELETE FROM activities WHERE owner_id = ? AND trip_id = ?'),
      insertDay: prepare(
        'INSERT INTO itinerary_days (owner_id, trip_id, id, date, title) VALUES (?, ?, ?, ?, ?)',
      ),
      insertActivity: prepare(`
        INSERT INTO activities (owner_id, trip_id, id, day_id, title, time, category, cost_minor,
                                position, travel_mode, notes, place_name, place_address, place_id,
                                latitude, longitude)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    };
  }

  list(ownerId: string): TripListing {
    const trips = this.statements.list.all(ownerId).map((row) =>
      immutable({
        id: tripId(row['id']),
        title: text(row['title']),
        destination: text(row['destination']),
        startDate: nullableText(row['startDate']),
        endDate: nullableText(row['endDate']),
        dayCount: Number(row['dayCount']),
        revision: Number(row['revision']),
      }),
    );
    return immutable({ trips, unreadableCount: 0 });
  }

  load(ownerId: string, id: TripId): StoredTrip | null {
    const validId = tripId(id);
    const row = this.statements.trip.get(ownerId, validId);
    if (!row) return null;
    try {
      const trip = parseTrip({
        id: row['id'],
        title: row['title'],
        destination: row['destination'],
        timeZone: row['time_zone'],
        currency: row['currency'],
        budgetMinor: row['budget_minor'],
        days: this.statements.days.all(ownerId, validId),
        activities: this.statements.activities.all(ownerId, validId).map(toActivity),
      });
      return immutable({ trip, revision: Number(row['revision']) });
    } catch {
      throw new AppError('storage', 'Saved trip data is invalid. It has been preserved.');
    }
  }

  save(ownerId: string, trip: Trip, expectedRevision: number | null): StoredTrip {
    const validated = parseTrip(trip);
    return this.transaction(() => {
      const current = this.currentRevision(ownerId, validated.id);
      const now = new Date().toISOString();
      let revision: number;
      if (expectedRevision === null) {
        if (current !== null) throw new AppError('conflict', 'A trip with this id already exists.');
        this.statements.insertTrip.run(ownerId, ...tripColumns(validated), now, now);
        revision = 1;
      } else {
        if (current === null) throw new AppError('not-found', 'Trip not found.');
        const result = this.statements.updateTrip.run(
          ...tripColumns(validated).slice(1),
          now,
          ownerId,
          validated.id,
          expectedRevision,
        );
        if (Number(result.changes) === 0) throw new AppError('conflict', CONFLICT);
        revision = expectedRevision + 1;
      }
      this.statements.deleteActivities.run(ownerId, validated.id);
      this.statements.deleteDays.run(ownerId, validated.id);
      for (const day of validated.days)
        this.statements.insertDay.run(ownerId, validated.id, day.id, day.date, day.title);
      for (const activity of validated.activities)
        this.statements.insertActivity.run(ownerId, ...activityColumns(validated.id, activity));
      return immutable({ trip: validated, revision });
    });
  }

  delete(ownerId: string, id: TripId, expectedRevision?: number): void {
    const validId = tripId(id);
    this.transaction(() => {
      const current = this.currentRevision(ownerId, validId);
      if (current === null) throw new AppError('not-found', 'Trip not found.');
      if (expectedRevision !== undefined && current !== expectedRevision)
        throw new AppError('conflict', 'This trip changed elsewhere. Reload it before deleting.');
      this.statements.deleteTrip.run(ownerId, validId);
    });
  }

  private currentRevision(ownerId: string, id: TripId): number | null {
    const row = this.statements.revision.get(ownerId, id);
    return row ? Number(row['revision']) : null;
  }

  private transaction<T>(work: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      if (this.db.isTransaction) this.db.exec('ROLLBACK');
      throw error;
    }
  }
}

function tripColumns(trip: Trip): [string, string, string, string, string, number] {
  return [trip.id, trip.title, trip.destination, trip.timeZone, trip.currency, trip.budgetMinor];
}
function activityColumns(tripId: TripId, activity: Activity): (string | number | null)[] {
  const place = activity.place;
  return [
    tripId,
    activity.id,
    activity.dayId,
    activity.title,
    activity.time,
    activity.category,
    activity.costMinor,
    activity.position,
    activity.travelMode ?? null,
    activity.notes ?? null,
    place?.name ?? null,
    place?.address ?? null,
    place?.placeId ?? null,
    place?.coordinates?.latitude ?? null,
    place?.coordinates?.longitude ?? null,
  ];
}
function toActivity(row: Row): Row {
  const coordinates =
    row['latitude'] === null ? null : { latitude: row['latitude'], longitude: row['longitude'] };
  return {
    id: row['id'],
    dayId: row['day_id'],
    title: row['title'],
    time: row['time'],
    category: row['category'],
    costMinor: row['cost_minor'],
    position: row['position'],
    travelMode: row['travel_mode'],
    notes: row['notes'],
    place:
      row['place_name'] === null
        ? null
        : {
            name: row['place_name'],
            address: row['place_address'],
            placeId: row['place_id'],
            coordinates,
          },
  };
}
function text(value: unknown): string {
  return String(value);
}
function nullableText(value: unknown): string | null {
  return value === null || value === undefined ? null : String(value);
}
