import {
  ChangeDetectionStrategy,
  Component,
  effect,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  ACTIVITY_CATEGORIES,
  Activity,
  ActivityCategory,
  ActivityDraft,
  Coordinates,
  Place,
  TRAVEL_MODES,
  TravelMode,
  isActivityCategory,
  isTravelMode,
} from '../../../core/domain/trip';
import { CurrencyCode, moneyInput, parseCostMinor } from '../../../core/domain/money';
import { DayId, isLocalTime, isTitle } from '../../../core/domain/primitives';

export interface ActivityFormContext {
  readonly dayId: DayId;
  readonly dayTitle: string;
  readonly date: string;
  readonly currency: CurrencyCode;
  readonly activity: Activity | null;
}

@Component({
  selector: 'app-activity-form',
  imports: [ReactiveFormsModule],
  templateUrl: './activity-form.html',
  styleUrl: './activity-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivityForm {
  readonly context = input.required<ActivityFormContext>();
  readonly busy = input(false);
  readonly saveError = input<string | null>(null);
  readonly completed = input(0);
  readonly placeSuggestions = input<readonly Place[]>([]);
  readonly searchingPlaces = input(false);
  readonly pickMode = input(false);
  readonly pickedCoordinates = input<Coordinates | null>(null);
  readonly resolvedPlace = input<Place | null>(null);

  readonly submitted = output<ActivityDraft>();
  readonly dirtyChange = output<boolean>();
  readonly cancelled = output<void>();
  readonly placeSearch = output<string>();
  readonly suggestionSelected = output<Place>();
  readonly pickModeChange = output<boolean>();

  readonly categories = ACTIVITY_CATEGORIES;
  readonly travelModes = TRAVEL_MODES;
  readonly coordError = signal<string | null>(null);

  readonly form = new FormGroup({
    title: new FormControl('', {
      nonNullable: true,
      validators: [(control) => (isTitle(control.value) ? null : { title: true })],
    }),
    time: new FormControl('', {
      nonNullable: true,
      validators: [(control) => (isLocalTime(control.value) ? null : { time: true })],
    }),
    category: new FormControl<ActivityCategory>('sightseeing', {
      nonNullable: true,
      validators: [(control) => (isActivityCategory(control.value) ? null : { category: true })],
    }),
    cost: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        (control) =>
          !control.value || parseCostMinor(control.value, this.context().currency) !== null
            ? null
            : { money: true },
      ],
    }),
  });

  readonly extras = new FormGroup({
    placeName: new FormControl('', { nonNullable: true }),
    placeAddress: new FormControl('', { nonNullable: true }),
    placeId: new FormControl('', { nonNullable: true }),
    latitude: new FormControl('', { nonNullable: true }),
    longitude: new FormControl('', { nonNullable: true }),
    travelMode: new FormControl<TravelMode | ''>('', { nonNullable: true }),
    notes: new FormControl('', { nonNullable: true }),
  });

  constructor() {
    let previousKey = '';
    let previousCompletion = -1;
    effect(() => {
      const context = this.context();
      const completed = this.completed();
      const key = [context.dayId, context.currency, context.activity?.id ?? 'new'].join(':');
      if (key === previousKey && completed === previousCompletion) return;
      previousKey = key;
      previousCompletion = completed;
      untracked(() => {
        const activity = context.activity;
        this.form.reset({
          title: activity?.title ?? '',
          time: activity?.time ?? '',
          category: activity?.category ?? 'sightseeing',
          cost: activity ? moneyInput(activity.costMinor, context.currency) : '',
        });
        this.extras.reset({
          placeName: activity?.place?.name ?? '',
          placeAddress: activity?.place?.address ?? '',
          placeId: activity?.place?.placeId ?? '',
          latitude:
            activity?.place?.coordinates !== undefined
              ? String(activity.place.coordinates.latitude)
              : '',
          longitude:
            activity?.place?.coordinates !== undefined
              ? String(activity.place.coordinates.longitude)
              : '',
          travelMode: activity?.travelMode ?? '',
          notes: activity?.notes ?? '',
        });
        this.coordError.set(null);
        this.dirtyChange.emit(false);
      });
    });

    effect(() => {
      const picked = this.pickedCoordinates();
      if (!picked) return;
      untracked(() => {
        const currentName = this.extras.controls.placeName.value.trim();
        const fallbackName = this.form.controls.title.value.trim() || 'Pinned location';
        this.extras.patchValue({
          placeName: currentName || fallbackName,
          placeId: '',
          latitude: String(picked.latitude),
          longitude: String(picked.longitude),
        });
        this.extras.markAsDirty();
        this.coordError.set(null);
        this.emitDirty();
      });
    });

    effect(() => {
      const resolved = this.resolvedPlace();
      if (!resolved) return;
      untracked(() => {
        this.extras.patchValue({
          placeName: resolved.name,
          placeAddress: resolved.address ?? '',
          placeId: resolved.placeId ?? '',
          latitude: resolved.coordinates !== undefined ? String(resolved.coordinates.latitude) : '',
          longitude:
            resolved.coordinates !== undefined ? String(resolved.coordinates.longitude) : '',
        });
        this.extras.markAsDirty();
        this.coordError.set(null);
        this.emitDirty();
      });
    });
  }

  invalid(field: keyof typeof this.form.controls): boolean {
    const control = this.form.controls[field];
    return control.touched && control.invalid;
  }

  changed(): void {
    this.coordError.set(null);
    this.emitDirty();
  }

  onPlaceInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.extras.controls.placeId.setValue('');
    this.placeSearch.emit(value);
    this.emitDirty();
  }

  chooseSuggestion(suggestion: Place): void {
    this.suggestionSelected.emit(suggestion);
  }

  clearLocation(): void {
    this.extras.patchValue({
      placeName: '',
      placeAddress: '',
      placeId: '',
      latitude: '',
      longitude: '',
    });
    this.extras.markAsDirty();
    this.coordError.set(null);
    this.placeSearch.emit('');
    this.emitDirty();
  }

  togglePickMode(): void {
    this.pickModeChange.emit(!this.pickMode());
  }

  submit(): void {
    if (this.busy()) return;
    this.form.controls.cost.updateValueAndValidity();
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const values = this.form.getRawValue();
    const costMinor = parseCostMinor(values.cost, this.context().currency);
    if (costMinor === null) return;

    const extra = this.extras.getRawValue();
    const placeResult = this.buildPlace(extra, values.title.trim());
    if (!placeResult.ok) {
      this.coordError.set(placeResult.error);
      return;
    }
    this.coordError.set(null);

    const existing = this.context().activity;
    const trimmedNotes = extra.notes.trim();
    const modeValue = extra.travelMode;

    const draft: ActivityDraft = {
      title: values.title.trim(),
      time: values.time,
      category: values.category,
      costMinor,
      ...(placeResult.place !== undefined
        ? { place: placeResult.place }
        : existing?.place
          ? { place: null }
          : {}),
      ...(trimmedNotes.length > 0
        ? { notes: trimmedNotes }
        : existing?.notes
          ? { notes: null }
          : {}),
      ...(isTravelMode(modeValue)
        ? { travelMode: modeValue }
        : existing?.travelMode
          ? { travelMode: null }
          : {}),
    };

    this.submitted.emit(draft);
  }

  private emitDirty(): void {
    this.dirtyChange.emit(this.form.dirty || this.extras.dirty);
  }

  private buildPlace(
    extra: ReturnType<typeof this.extras.getRawValue>,
    fallbackTitle: string,
  ):
    | { readonly ok: true; readonly place: Place | undefined }
    | { readonly ok: false; readonly error: string } {
    const name = extra.placeName.trim();
    const address = extra.placeAddress.trim();
    const placeId = extra.placeId.trim();
    const latText = extra.latitude.trim();
    const lngText = extra.longitude.trim();

    if (!name && !latText && !lngText) {
      return { ok: true, place: undefined };
    }

    let coordinates: Coordinates | undefined;
    if (latText || lngText) {
      const latitude = Number(latText);
      const longitude = Number(lngText);
      if (
        !latText ||
        !lngText ||
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        Math.abs(latitude) > 90 ||
        Math.abs(longitude) > 180
      ) {
        return {
          ok: false,
          error:
            'Enter both latitude (-90 to 90) and longitude (-180 to 180), or leave both blank.',
        };
      }
      coordinates = { latitude, longitude };
    }

    return {
      ok: true,
      place: {
        name: (name || fallbackTitle).slice(0, 200),
        ...(address ? { address: address.slice(0, 1000) } : {}),
        ...(placeId ? { placeId: placeId.slice(0, 300) } : {}),
        ...(coordinates ? { coordinates } : {}),
      },
    };
  }
}
