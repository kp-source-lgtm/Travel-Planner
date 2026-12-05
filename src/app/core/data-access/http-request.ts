import { InjectionToken } from '@angular/core';
import { firstValueFrom, Observable, TimeoutError, timeout } from 'rxjs';
import { AppError } from '../domain/errors';

export const TRIP_REQUEST_TIMEOUT_MS = 15_000;
export const TRIP_REQUEST_TIMEOUT = new InjectionToken<number>('TRIP_REQUEST_TIMEOUT', {
  providedIn: 'root',
  factory: () => TRIP_REQUEST_TIMEOUT_MS,
});
export const REQUEST_REFUSED_MESSAGE = 'The trip server refused this request.';

export async function sendHttpRequest<T>(request: Observable<T>, timeoutMs: number): Promise<T> {
  try {
    return await firstValueFrom(request.pipe(timeout({ first: timeoutMs })));
  } catch (error) {
    if (error instanceof TimeoutError) {
      throw new AppError(
        'storage',
        'The trip server took too long to respond. Check that it is running and retry.',
      );
    }
    throw error;
  }
}
