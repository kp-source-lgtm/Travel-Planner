import { Pipe, PipeTransform } from '@angular/core';
import { CurrencyCode, toMajorUnits } from '../core/domain/money';

@Pipe({ name: 'money', pure: true })
export class MoneyPipe implements PipeTransform {
  private readonly formatters = new Map<CurrencyCode, Intl.NumberFormat>();
  transform(minor: number, currency: CurrencyCode): string {
    let formatter = this.formatters.get(currency);
    if (!formatter) {
      formatter = new Intl.NumberFormat('en', { style: 'currency', currency });
      this.formatters.set(currency, formatter);
    }
    return formatter.format(toMajorUnits(minor, currency));
  }
}
