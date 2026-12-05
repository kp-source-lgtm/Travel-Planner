import { computed, inject, Injectable, InjectionToken, signal } from '@angular/core';
import { TripRepository } from '../data-access/trip-repository';
import { AppError, Result, failure } from '../domain/errors';
import { TripId, immutable } from '../domain/primitives';

/** The pre-SQLite browser store, if the app still has one to import from. */
export const LEGACY_TRIP_REPOSITORY = new InjectionToken<TripRepository | null>(
  'LEGACY_TRIP_REPOSITORY',
  { providedIn: 'root', factory: () => null },
);

export interface LegacyImportReport {
  readonly imported: number;
  /** Already on the server when the import reached them; the browser copy is kept. */
  readonly skipped: number;
  readonly failed: number;
  readonly unreadable: number;
}

/**
 * Copies browser-saved trips into the current repository. Browser records are never modified:
 * a trip counts as pending only while its id is missing from the server catalog.
 */
@Injectable()
export class LegacyTripImport {
  private readonly legacy = inject(LEGACY_TRIP_REPOSITORY);
  private readonly repository = inject(TripRepository);
  private readonly pendingIds = signal<readonly TripId[]>([]);
  private readonly unreadableCount = signal(0);
  private readonly importingState = signal(false);
  private generation = 0;
  readonly pending = computed(() => this.pendingIds().length);
  readonly unreadable = this.unreadableCount.asReadonly();
  readonly importing = this.importingState.asReadonly();

  /** Never throws: if either store cannot be read, nothing is offered for import. */
  async scan(): Promise<void> {
    const generation = ++this.generation;
    let pending: readonly TripId[] = [];
    let unreadable = 0;
    if (this.legacy) {
      try {
        const [local, server] = await Promise.all([this.legacy.list(), this.repository.list()]);
        const known = new Set<string>(server.trips.map((trip) => trip.id));
        pending = local.trips.map((trip) => trip.id).filter((id) => !known.has(id));
        unreadable = local.unreadableCount;
      } catch {
        pending = [];
        unreadable = 0;
      }
    }
    if (generation !== this.generation) return;
    this.pendingIds.set(immutable(pending));
    this.unreadableCount.set(unreadable);
  }

  async importAll(): Promise<Result<LegacyImportReport>> {
    if (this.importing())
      return { ok: false, error: { code: 'busy', message: 'An import is already running.' } };
    const legacy = this.legacy;
    if (!legacy)
      return { ok: true, value: immutable({ imported: 0, skipped: 0, failed: 0, unreadable: 0 }) };
    this.importingState.set(true);
    // Any scan that started before the import must not overwrite the result of the rescan below.
    this.generation++;
    try {
      const [local, server] = await Promise.all([legacy.list(), this.repository.list()]);
      const known = new Set<string>(server.trips.map((trip) => trip.id));
      let imported = 0,
        skipped = 0,
        failed = 0;
      for (const summary of local.trips) {
        if (known.has(summary.id)) {
          skipped++;
          continue;
        }
        try {
          const stored = await legacy.load(summary.id);
          if (!stored) {
            skipped++;
            continue;
          }
          await this.repository.save(stored.trip, null);
          imported++;
        } catch (error) {
          if (error instanceof AppError && error.code === 'conflict') skipped++;
          else failed++;
        }
      }
      await this.scan();
      return {
        ok: true,
        value: immutable({ imported, skipped, failed, unreadable: local.unreadableCount }),
      };
    } catch (error) {
      return { ok: false, error: failure(error) };
    } finally {
      this.importingState.set(false);
    }
  }
}
