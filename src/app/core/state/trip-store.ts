import { computed, inject, Injectable, InjectionToken, signal } from '@angular/core';
import { TripRepository, StoredTrip } from '../data-access/trip-repository';
import {
  Activity,
  ActivityDraft,
  ActivityPatch,
  DayDraft,
  Trip,
  TripDetailsPatch,
} from '../domain/trip';
import { ActivityId, DayId, TripId, activityId } from '../domain/primitives';
import { AppError, Failure, Result, failure } from '../domain/errors';
import * as commands from '../domain/trip-commands';
import { indexActivities, spendingByCategory, summarizeBudget } from '../domain/trip-selectors';

export const ACTIVITY_ID_FACTORY = new InjectionToken<() => ActivityId>('ACTIVITY_ID_FACTORY', {
  providedIn: 'root',
  factory: () => () => activityId(crypto.randomUUID()),
});
export const TRIP_SEED = new InjectionToken<(id: TripId) => Trip | null>('TRIP_SEED', {
  providedIn: 'root',
  factory: () => () => null,
});
export type LoadState =
  | { readonly status: 'idle' | 'loading' }
  | { readonly status: 'ready'; readonly stored: StoredTrip }
  | { readonly status: 'error'; readonly error: Failure };
export type SaveState =
  { readonly status: 'idle' | 'saving' } | { readonly status: 'error'; readonly error: Failure };
const EMPTY_ACTIVITIES: readonly Activity[] = Object.freeze([]);

/** Provided by the trip page, not globally: each page owns its state and selection. */
@Injectable()
export class TripStore {
  private readonly repository = inject(TripRepository);
  private readonly seed = inject(TRIP_SEED);
  private readonly newId = inject(ACTIVITY_ID_FACTORY);
  private readonly loadState = signal<LoadState>({ status: 'idle' });
  private readonly saveState = signal<SaveState>({ status: 'idle' });
  private readonly selection = signal<DayId | null>(null);
  private loadGeneration = 0;

  readonly state = this.loadState.asReadonly();
  readonly save = this.saveState.asReadonly();
  readonly saving = computed(() => this.save().status === 'saving');
  readonly trip = computed(() => {
    const state = this.state();
    return state.status === 'ready' ? state.stored.trip : null;
  });
  readonly selectedDayId = this.selection.asReadonly();
  readonly selectedDay = computed(
    () => this.trip()?.days.find((day) => day.id === this.selectedDayId()) ?? null,
  );
  private readonly activities = computed(() => this.trip()?.activities ?? EMPTY_ACTIVITIES);
  private readonly activityIndex = computed(() => indexActivities(this.activities()));
  private readonly spending = computed(() => spendingByCategory(this.activities()));
  readonly activitiesForSelectedDay = computed(() => {
    const selected = this.selectedDayId();
    return selected ? (this.activityIndex().get(selected) ?? EMPTY_ACTIVITIES) : EMPTY_ACTIVITIES;
  });
  readonly budget = computed(() => summarizeBudget(this.trip()?.budgetMinor ?? 0, this.spending()));

  async load(id: TripId): Promise<void> {
    const generation = ++this.loadGeneration;
    this.loadState.set({ status: 'loading' });
    this.saveState.set({ status: 'idle' });
    try {
      let stored = await this.repository.load(id);
      if (generation !== this.loadGeneration) return;
      if (!stored) {
        const initial = this.seed(id);
        if (!initial) throw new AppError('not-found', 'Trip not found.');
        try {
          stored = await this.repository.save(initial, null);
        } catch (error) {
          if (!(error instanceof AppError) || error.code !== 'conflict') throw error;
          stored = await this.repository.load(id);
          if (!stored) throw error;
        }
      }
      if (generation !== this.loadGeneration) return;
      this.publish(stored);
    } catch (error) {
      if (generation !== this.loadGeneration) return;
      this.loadState.set({ status: 'error', error: failure(error) });
      this.selection.set(null);
    }
  }

  selectDay(id: DayId): Result {
    if (this.saving())
      return { ok: false, error: { code: 'busy', message: 'Wait for the current save.' } };
    if (!this.trip()?.days.some((day) => day.id === id))
      return { ok: false, error: { code: 'not-found', message: 'Day not found.' } };
    this.selection.set(id);
    return { ok: true, value: undefined };
  }

  addActivity(day: DayId, input: ActivityDraft): Promise<Result> {
    return this.change((trip) => commands.addActivity(trip, day, input, this.newId()));
  }
  updateActivity(id: ActivityId, patch: ActivityPatch): Promise<Result> {
    return this.change((trip) => commands.updateActivity(trip, id, patch));
  }
  moveActivity(id: ActivityId, day: DayId, position?: number): Promise<Result> {
    return this.change((trip) => commands.moveActivity(trip, id, day, position));
  }
  removeActivity(id: ActivityId): Promise<Result> {
    return this.change((trip) => commands.removeActivity(trip, id));
  }
  updateDetails(patch: TripDetailsPatch): Promise<Result> {
    return this.change((trip) => commands.updateTripDetails(trip, patch));
  }
  replaceDays(days: readonly DayDraft[]): Promise<Result> {
    return this.change((trip) => commands.replaceDays(trip, days));
  }
  resetDemo(): Promise<Result> {
    return this.change((trip) => {
      const seed = this.seed(trip.id);
      if (!seed) throw new AppError('not-found', 'No demo exists for this trip.');
      return seed;
    });
  }
  async deleteTrip(): Promise<Result> {
    if (this.saving())
      return { ok: false, error: { code: 'busy', message: 'A save is already in progress.' } };
    const state = this.state();
    if (state.status !== 'ready')
      return { ok: false, error: { code: 'busy', message: 'Load a trip before making changes.' } };
    this.saveState.set({ status: 'saving' });
    const generation = this.loadGeneration;
    try {
      await this.repository.delete(state.stored.trip.id, state.stored.revision);
      if (generation !== this.loadGeneration) {
        return {
          ok: false,
          error: { code: 'conflict', message: 'The active trip changed while deleting.' },
        };
      }
      this.loadState.set({ status: 'idle' });
      this.saveState.set({ status: 'idle' });
      this.selection.set(null);
      return { ok: true, value: undefined };
    } catch (error) {
      const issue = failure(error);
      if (generation !== this.loadGeneration) return { ok: false, error: issue };
      this.saveState.set({ status: 'error', error: issue });
      return { ok: false, error: issue };
    }
  }

  private async change(update: (trip: Trip) => Trip): Promise<Result> {
    if (this.saving())
      return { ok: false, error: { code: 'busy', message: 'A save is already in progress.' } };
    const state = this.state();
    if (state.status !== 'ready')
      return { ok: false, error: { code: 'busy', message: 'Load a trip before making changes.' } };
    this.saveState.set({ status: 'saving' });
    const generation = this.loadGeneration;
    try {
      const next = update(state.stored.trip);
      const stored = await this.repository.save(next, state.stored.revision);
      if (generation !== this.loadGeneration)
        return {
          ok: false,
          error: { code: 'conflict', message: 'The active trip changed while saving.' },
        };
      this.publish(stored);
      this.saveState.set({ status: 'idle' });
      return { ok: true, value: undefined };
    } catch (error) {
      const issue = failure(error);
      if (generation !== this.loadGeneration) return { ok: false, error: issue };
      this.saveState.set({ status: 'error', error: issue });
      return { ok: false, error: issue };
    }
  }

  private publish(stored: StoredTrip): void {
    this.loadState.set({ status: 'ready', stored });
    const selected = this.selection();
    this.selection.set(
      stored.trip.days.some((day) => day.id === selected)
        ? selected
        : (stored.trip.days[0]?.id ?? null),
    );
  }
}
