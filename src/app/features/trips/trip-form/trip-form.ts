import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, ValidationErrors } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CreateTripInput, itineraryDates } from '../../../core/domain/trip-creation';
import {
  TimeZoneOption,
  describeTimeZone,
  resolveTimeZoneInput,
  searchTimeZones,
} from '../../../core/domain/location-directory';
import {
  CurrencyCode,
  CURRENCY_DECIMALS,
  currencyCode,
  parseCostMinor,
} from '../../../core/domain/money';
import { isTitle, localDate } from '../../../core/domain/primitives';
import { timeZone } from '../../../core/domain/trip-validation';

function valid(check: () => unknown): boolean {
  try {
    check();
    return true;
  } catch {
    return false;
  }
}

@Component({
  selector: 'app-trip-form',
  imports: [ReactiveFormsModule],
  templateUrl: './trip-form.html',
  styleUrl: './trip-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TripForm {
  readonly busy = input(false);
  readonly saveError = input<string | null>(null);
  readonly submitted = output<CreateTripInput>();
  readonly dirtyChange = output<boolean>();
  readonly currencies = Object.keys(CURRENCY_DECIMALS) as CurrencyCode[];

  readonly zoneQuery = signal('');
  readonly zoneDropdownOpen = signal(false);
  readonly startDateSignal = signal('');
  private zoneEditedManually = false;

  readonly referenceDate = computed(() => {
    const start = this.startDateSignal();
    if (/^\d{4}-\d{2}-\d{2}$/.test(start)) {
      const parsed = new Date(start + 'T12:00:00Z');
      if (Number.isFinite(parsed.getTime())) return parsed;
    }
    return new Date();
  });

  readonly matchingTimeZones = computed<readonly TimeZoneOption[]>(() =>
    searchTimeZones(this.zoneQuery(), this.referenceDate(), 8),
  );

  readonly resolvedZoneSummary = computed<TimeZoneOption | null>(() => {
    const resolved = resolveTimeZoneInput(this.zoneQuery(), this.referenceDate());
    return resolved ? describeTimeZone(resolved, this.referenceDate()) : null;
  });

  readonly form = new FormGroup(
    {
      title: new FormControl('', {
        nonNullable: true,
        validators: [(control) => (isTitle(control.value) ? null : { title: true })],
      }),
      destination: new FormControl('', {
        nonNullable: true,
        validators: [(control) => (isTitle(control.value) ? null : { title: true })],
      }),
      startDate: new FormControl('', {
        nonNullable: true,
        validators: [(control) => (valid(() => localDate(control.value)) ? null : { date: true })],
      }),
      endDate: new FormControl('', {
        nonNullable: true,
        validators: [(control) => (valid(() => localDate(control.value)) ? null : { date: true })],
      }),
      timeZone: new FormControl(Intl.DateTimeFormat().resolvedOptions().timeZone, {
        nonNullable: true,
        validators: [
          (control) => {
            const resolved = resolveTimeZoneInput(control.value, this.referenceDate());
            return resolved !== null && valid(() => timeZone(resolved)) ? null : { zone: true };
          },
        ],
      }),
      currency: new FormControl<CurrencyCode>('AUD', {
        nonNullable: true,
        validators: [
          (control) => (valid(() => currencyCode(control.value)) ? null : { currency: true }),
        ],
      }),
      budget: new FormControl('', {
        nonNullable: true,
        validators: [
          (control): ValidationErrors | null => {
            if (!control.value) return { budget: true };
            return parseCostMinor(control.value, this.form.controls.currency.value) !== null
              ? null
              : { budget: true };
          },
        ],
      }),
    },
    {
      validators: [
        (group) => {
          const start = group.get('startDate')?.value as string;
          const end = group.get('endDate')?.value as string;
          if (!valid(() => localDate(start)) || !valid(() => localDate(end))) return null;
          try {
            itineraryDates(start, end);
            return null;
          } catch (error) {
            return { dateRange: error instanceof Error ? error.message : 'Invalid date range.' };
          }
        },
      ],
    },
  );

  constructor() {
    this.zoneQuery.set(this.form.controls.timeZone.value);
    this.form.controls.currency.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.form.controls.budget.updateValueAndValidity());
    this.form.controls.startDate.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((value) => {
        this.startDateSignal.set(value);
        this.form.controls.timeZone.updateValueAndValidity({ emitEvent: false });
      });
    this.form.controls.timeZone.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((value) => this.zoneQuery.set(value));
  }

  invalid(field: keyof typeof this.form.controls): boolean {
    const control = this.form.controls[field];
    return control.touched && control.invalid;
  }

  changed(): void {
    this.dirtyChange.emit(this.form.dirty);
  }

  onDestinationInput(): void {
    if (this.zoneEditedManually) return;
    const dest = this.form.controls.destination.value.trim();
    if (dest.length < 3) return;
    const matches = searchTimeZones(dest, this.referenceDate(), 1);
    const best = matches[0];
    if (best) {
      this.form.controls.timeZone.setValue(best.timeZone);
      this.form.controls.timeZone.markAsDirty();
      this.changed();
    }
  }

  onZoneFocus(): void {
    this.zoneDropdownOpen.set(true);
  }

  onZoneInput(event: Event): void {
    this.zoneEditedManually = true;
    this.zoneQuery.set((event.target as HTMLInputElement).value);
    this.zoneDropdownOpen.set(true);
    this.changed();
  }

  onZoneBlur(): void {
    this.zoneDropdownOpen.set(false);
    const current = this.form.controls.timeZone.value;
    const resolved = resolveTimeZoneInput(current, this.referenceDate());
    if (resolved && resolved !== current) {
      this.form.controls.timeZone.setValue(resolved);
    }
  }

  selectTimeZone(option: TimeZoneOption): void {
    this.zoneEditedManually = true;
    this.form.controls.timeZone.setValue(option.timeZone);
    this.form.controls.timeZone.markAsDirty();
    this.zoneDropdownOpen.set(false);
    this.changed();
  }

  submit(): void {
    if (this.busy()) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const values = this.form.getRawValue();
    const budgetMinor = parseCostMinor(values.budget, values.currency);
    const resolvedZone = resolveTimeZoneInput(values.timeZone, this.referenceDate());
    if (budgetMinor === null || resolvedZone === null) return;
    this.submitted.emit({
      title: values.title.trim(),
      destination: values.destination.trim(),
      startDate: values.startDate,
      endDate: values.endDate,
      timeZone: resolvedZone,
      currency: values.currency,
      budgetMinor,
    });
  }
}
