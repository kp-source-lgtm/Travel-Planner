import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, ValidationErrors } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CreateTripInput, itineraryDates } from '../../../core/domain/trip-creation';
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
  readonly timeZones = [
    ...new Set([
      Intl.DateTimeFormat().resolvedOptions().timeZone,
      'UTC',
      'Australia/Sydney',
      'Asia/Tokyo',
      'Asia/Singapore',
      'Europe/London',
      'Europe/Paris',
      'America/New_York',
      'America/Los_Angeles',
    ]),
  ];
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
        validators: [(control) => (valid(() => timeZone(control.value)) ? null : { zone: true })],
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
    this.form.controls.currency.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.form.controls.budget.updateValueAndValidity());
  }
  invalid(field: keyof typeof this.form.controls): boolean {
    const control = this.form.controls[field];
    return control.touched && control.invalid;
  }
  changed(): void {
    this.dirtyChange.emit(this.form.dirty);
  }
  submit(): void {
    if (this.busy()) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const values = this.form.getRawValue();
    const budgetMinor = parseCostMinor(values.budget, values.currency);
    if (budgetMinor === null) return;
    this.submitted.emit({
      title: values.title.trim(),
      destination: values.destination.trim(),
      startDate: values.startDate,
      endDate: values.endDate,
      timeZone: values.timeZone,
      currency: values.currency,
      budgetMinor,
    });
  }
}
