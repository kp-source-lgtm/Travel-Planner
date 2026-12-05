import { TitleCasePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TripStore } from '../../../core/state/trip-store';
import { TripMapStore } from '../../../core/state/trip-map-store';
import {
  Activity,
  ActivityDraft,
  Place,
  TRAVEL_MODES,
  isTravelMode,
} from '../../../core/domain/trip';
import { formatDistance, formatDuration } from '../../../core/domain/route';
import { formatGmtOffset } from '../../../core/domain/location-directory';
import { DayId, TripId, tripId } from '../../../core/domain/primitives';
import { ActivityForm, ActivityFormContext } from '../../activities/activity-form/activity-form';
import { ActivityCard } from '../../activities/activity-card/activity-card';
import { BudgetSummary } from '../budget-summary/budget-summary';
import { TripMap } from '../trip-map/trip-map';

type PageAction =
  | { readonly kind: 'day'; readonly id: DayId }
  | { readonly kind: 'edit' | 'delete'; readonly activity: Activity }
  | { readonly kind: 'cancel' | 'reset' | 'reload' | 'delete-trip' };

@Component({
  selector: 'app-trip-page',
  imports: [ActivityForm, ActivityCard, BudgetSummary, TripMap, TitleCasePipe],
  providers: [TripStore, TripMapStore],
  templateUrl: './trip-page.html',
  styleUrl: './trip-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TripPage {
  readonly store = inject(TripStore);
  readonly mapStore = inject(TripMapStore);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private currentId: TripId | null = null;
  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  readonly travelModes = TRAVEL_MODES;
  readonly formatDistance = formatDistance;
  readonly formatDuration = formatDuration;
  readonly formatGmtOffset = formatGmtOffset;
  readonly editing = signal<Activity | null>(null);
  readonly dirty = signal(false);
  readonly activityFormOpen = signal(false);
  readonly draggedActivity = signal<Activity | null>(null);
  readonly dropMarker = signal<{ id: Activity['id']; after: boolean } | null>(null);
  readonly completed = signal(0);
  readonly notice = signal<string | null>(null);
  readonly formError = signal<string | null>(null);
  readonly routeError = signal<string | null>(null);
  readonly pendingAction = signal<PageAction | null>(null);
  readonly resolvedPlace = signal<Place | null>(null);

  readonly context = computed<ActivityFormContext | null>(() => {
    const trip = this.store.trip(),
      day = this.store.selectedDay();
    return trip && day
      ? {
          dayId: day.id,
          dayTitle: day.title,
          date: day.date,
          currency: trip.currency,
          activity: this.editing(),
        }
      : null;
  });
  readonly loadError = computed(() => {
    const state = this.store.state();
    return this.routeError() ?? (state.status === 'error' ? state.error.message : null);
  });
  readonly saveError = computed(() => {
    const state = this.store.save();
    return state.status === 'error' ? state.error : null;
  });
  readonly confirmation = computed(() => {
    const action = this.pendingAction();
    const discard = this.dirty() ? ' Your unsaved form changes will be discarded.' : '';
    if (action?.kind === 'delete') return 'Delete “' + action.activity.title + '”?' + discard;
    if (action?.kind === 'delete-trip') {
      const name = this.store.trip()?.title ?? 'this trip';
      return 'Delete “' + name + '”? This will remove the itinerary and its activities.' + discard;
    }
    if (action?.kind === 'reset')
      return 'Replace this saved trip with the sample Tokyo itinerary?' + discard;
    return 'Continue with this action?' + discard;
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      if (this.searchTimer) clearTimeout(this.searchTimer);
    });
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.activityFormOpen.set(false);
      this.endActivityDrag();
      this.clearDraft();
      this.notice.set(null);
      this.pendingAction.set(null);
      this.routeError.set(null);
      try {
        this.currentId = tripId(params.get('tripId'));
        void this.store.load(this.currentId);
      } catch {
        this.currentId = null;
        this.routeError.set('This trip link has an invalid identifier.');
      }
    });
  }

  async submit(draft: ActivityDraft): Promise<void> {
    const context = this.context();
    if (!context || this.store.saving()) return;
    const trip = this.currentId;
    this.formError.set(null);
    this.notice.set(null);
    const result = context.activity
      ? await this.store.updateActivity(context.activity.id, draft)
      : await this.store.addActivity(context.dayId, draft);
    if (trip !== this.currentId) return;
    if (result.ok) {
      this.clearDraft();
      this.notice.set(
        context.activity ? 'Activity updated and saved.' : 'Activity added and saved.',
      );
    } else this.formError.set(result.error.message);
  }

  toggleActivityForm(): void {
    const open = !this.activityFormOpen();
    this.activityFormOpen.set(open);
    if (!open) this.mapStore.setPickMode(false);
  }

  startActivityDrag(activity: Activity, event: DragEvent): void {
    const transfer = event.dataTransfer;
    if (!transfer || this.store.saving() || this.pendingAction()) {
      event.preventDefault();
      return;
    }
    this.draggedActivity.set(activity);
    transfer.effectAllowed = 'move';
    transfer.setData('text/plain', activity.id);
    const row = event.currentTarget as HTMLElement;
    const bounds = row.getBoundingClientRect();
    transfer.setDragImage(row, event.clientX - bounds.left, event.clientY - bounds.top);
  }

  previewActivityDrop(target: Activity, event: DragEvent): void {
    const drop = this.activityDrop(target, event);
    if (!drop) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    const marker =
      drop.position === drop.source.position ? null : { id: target.id, after: drop.after };
    const current = this.dropMarker();
    if (marker?.id !== current?.id || marker?.after !== current?.after) this.dropMarker.set(marker);
  }

  dropActivity(target: Activity, event: DragEvent): void {
    const drop = this.activityDrop(target, event);
    if (!drop) return;
    event.preventDefault();
    this.endActivityDrag();
    void this.moveTo(drop.source, drop.position);
  }

  leaveActivityList(event: DragEvent): void {
    const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect();
    if (
      event.clientX < bounds.left ||
      event.clientX >= bounds.right ||
      event.clientY < bounds.top ||
      event.clientY >= bounds.bottom
    ) {
      this.dropMarker.set(null);
    }
  }

  endActivityDrag(): void {
    this.draggedActivity.set(null);
    this.dropMarker.set(null);
  }

  private activityDrop(target: Activity, event: DragEvent) {
    const source = this.draggedActivity();
    if (!source || source.dayId !== target.dayId || this.store.saving() || this.pendingAction()) {
      return null;
    }
    const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const after = event.clientY >= bounds.top + bounds.height / 2;
    const slot = target.position + (after ? 1 : 0);
    return { source, after, position: slot - (source.position < slot ? 1 : 0) };
  }

  moveOffset(activity: Activity, delta: -1 | 1): Promise<void> {
    return this.moveTo(activity, activity.position + delta);
  }

  private async moveTo(activity: Activity, position: number): Promise<void> {
    if (this.store.saving() || this.pendingAction() || activity.position === position) return;
    this.notice.set(null);
    const result = await this.store.moveActivity(activity.id, activity.dayId, position);
    if (result.ok) this.notice.set('Itinerary order updated.');
  }

  async changeLegMode(activity: Activity, event: Event): Promise<void> {
    const raw = (event.target as HTMLSelectElement).value;
    if (this.store.saving() || this.pendingAction()) return;
    this.notice.set(null);
    const travelMode = isTravelMode(raw) ? raw : null;
    const result = await this.store.updateActivity(activity.id, { travelMode });
    if (result.ok) this.notice.set('Leg travel mode updated.');
  }

  onPlaceSearch(query: string): void {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    if (query.trim().length < 2) {
      this.mapStore.clearSuggestions();
      return;
    }
    this.searchTimer = setTimeout(() => {
      void this.mapStore.searchPlaces(query);
    }, 220);
  }

  async onSuggestionSelected(suggestion: Place): Promise<void> {
    const resolved = await this.mapStore.resolveSuggestion(suggestion);
    this.resolvedPlace.set(resolved);
    if (resolved.coordinates) {
      this.mapStore.previewLocation(resolved.coordinates);
    }
  }

  request(action: PageAction): void {
    if (this.store.saving()) return;
    if (
      this.dirty() ||
      action.kind === 'delete' ||
      action.kind === 'reset' ||
      action.kind === 'delete-trip'
    )
      this.pendingAction.set(action);
    else void this.perform(action);
  }
  confirmAction(): void {
    const action = this.pendingAction();
    this.pendingAction.set(null);
    if (action) void this.perform(action);
  }

  private async perform(action: PageAction): Promise<void> {
    this.notice.set(null);
    if (action.kind === 'day') {
      if (this.store.selectDay(action.id).ok) {
        this.activityFormOpen.set(false);
        this.endActivityDrag();
        this.mapStore.focusActivity(null);
        this.clearDraft();
      }
    } else if (action.kind === 'edit') {
      this.clearDraft();
      this.editing.set(action.activity);
      this.activityFormOpen.set(true);
      this.mapStore.focusActivity(action.activity.id);
    } else if (action.kind === 'cancel') {
      this.clearDraft();
    } else if (action.kind === 'reload') {
      this.clearDraft();
      if (this.currentId) await this.store.load(this.currentId);
    } else if (action.kind === 'delete-trip') {
      const result = await this.store.deleteTrip();
      if (result.ok) {
        this.clearDraft();
        await this.router.navigate(['/trips']);
      }
    } else {
      const result =
        action.kind === 'delete'
          ? await this.store.removeActivity(action.activity.id)
          : await this.store.resetDemo();
      if (result.ok) {
        this.clearDraft();
        this.notice.set(
          action.kind === 'delete' ? 'Activity deleted and saved.' : 'Demo restored and saved.',
        );
      }
    }
  }

  private clearDraft(): void {
    this.editing.set(null);
    this.dirty.set(false);
    this.formError.set(null);
    this.resolvedPlace.set(null);
    this.mapStore.setPickMode(false);
    this.mapStore.clearPickedCoordinates();
    this.mapStore.clearSuggestions();
    this.completed.update((value) => value + 1);
  }
  canLeave(): boolean {
    if (this.store.saving()) return false;
    return (
      !this.dirty() || globalThis.confirm('Discard unsaved activity changes and leave this trip?')
    );
  }
  @HostListener('window:beforeunload', ['$event'])
  beforeUnload(event: BeforeUnloadEvent): void {
    if (this.dirty() || this.store.saving()) event.preventDefault();
  }
}
