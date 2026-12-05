import { requireCondition } from './errors';
import { Branded } from './primitives';

export const CURRENCY_DECIMALS = { AUD: 2, USD: 2, EUR: 2, JPY: 0 } as const;
export type CurrencyCode = keyof typeof CURRENCY_DECIMALS;
export type MinorUnits = Branded<number, 'MinorUnits'>;
export const MAX_MONEY_MINOR = 1_000_000_000_000;

export function currencyCode(value: unknown): CurrencyCode {
  requireCondition(
    typeof value === 'string' && Object.hasOwn(CURRENCY_DECIMALS, value),
    'Unsupported currency.',
  );
  return value as CurrencyCode;
}
export function minorUnits(value: unknown): MinorUnits {
  requireCondition(
    typeof value === 'number' &&
      Number.isSafeInteger(value) &&
      value >= 0 &&
      value <= MAX_MONEY_MINOR,
    'Amount must be a non-negative integer within the supported money limit.',
  );
  return value as MinorUnits;
}

/** Decimal input becomes integer minor units without floating-point multiplication. */
export function parseCostMinor(value: unknown, currency: CurrencyCode): MinorUnits | null {
  if (typeof value !== 'string') return null;
  const decimals = CURRENCY_DECIMALS[currency];
  const pattern = decimals === 0 ? /^\d+$/ : /^\d+(?:\.\d{1,2})?$/;
  const text = value.trim();
  if (!pattern.test(text)) return null;
  const [whole = '', fraction = ''] = text.split('.');
  const amount = Number(whole + fraction.padEnd(decimals, '0'));
  return Number.isSafeInteger(amount) && amount <= MAX_MONEY_MINOR ? (amount as MinorUnits) : null;
}
export function toMajorUnits(minor: number, currency: CurrencyCode): number {
  return minor / 10 ** CURRENCY_DECIMALS[currency];
}
export function moneyInput(minor: MinorUnits, currency: CurrencyCode): string {
  return toMajorUnits(minor, currency).toFixed(CURRENCY_DECIMALS[currency]);
}
export function addMoney(left: number, right: number): number {
  const total = left + right;
  requireCondition(
    Number.isSafeInteger(total),
    'The combined trip cost exceeds the safe money limit.',
  );
  return total;
}
