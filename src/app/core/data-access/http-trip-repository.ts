import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { REQUEST_REFUSED_MESSAGE, TRIP_REQUEST_TIMEOUT, sendHttpRequest } from './http-request';
import { AppError, ErrorCode, requireCondition } from '../domain/errors';
import { TripId, immutable, tripId } from '../domain/primitives';
import { parseCatalogEntry } from '../domain/trip-creation';
import { Trip } from '../domain/trip';
import { parseTrip, record } from '../domain/trip-validation';
import { StoredTrip, TripListing, TripRepository } from './trip-repository';

const tripsUrl = '/api/trips';
const commonErrors: Partial<Record<number, readonly [ErrorCode, string]>> = {
  0: ['storage', "Can't reach the trip server. Check that it is running and retry."],
  400: ['validation', 'The trip could not be saved because it is invalid.'],
  403: ['storage', REQUEST_REFUSED_MESSAGE],
  401: ['unauthenticated', 'Your session has ended. Sign in again.'],
  404: ['not-found', 'Trip not found.'],
  409: ['conflict', 'This trip changed elsewhere. Reload it before saving again.'],
  412: ['conflict', 'This trip changed elsewhere. Reload it before saving again.'],
  413: ['validation', 'The trip is too large to save. Reduce its size and retry.'],
  428: ['storage', 'The save request was rejected. Reload and retry.'],
};

function requestError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  const fallback = 'The server could not complete the request. Please try again.';
  if (!(error instanceof HttpErrorResponse)) return new AppError('storage', fallback);
  const [code, message] = commonErrors[error.status] ?? ['storage', fallback];
  if (error.status === 403) return new AppError(code, message);
  const body: unknown = error.error;
  if (error.status >= 400 && body !== null && typeof body === 'object' && !Array.isArray(body)) {
    const details = body as Record<string, unknown>;
    if (
      typeof details['code'] === 'string' &&
      details['code'].trim() &&
      typeof details['message'] === 'string' &&
      details['message'].trim()
    ) {
      return new AppError(code, details['message']);
    }
  }
  return new AppError(code, message);
}

function decode<T>(read: () => T): T {
  try {
    return read();
  } catch {
    throw new AppError('storage', 'The trip server returned invalid data.');
  }
}

function storedTrip(data: unknown, id: TripId): StoredTrip {
  return decode(() => {
    const body = record(data);
    const revision = body['revision'];
    requireCondition(
      typeof revision === 'number' && Number.isSafeInteger(revision) && revision >= 1,
      'Invalid trip revision.',
    );
    const trip = parseTrip(body['trip']);
    requireCondition(trip.id === id, 'Trip identity does not match the request.');
    return immutable({ trip, revision });
  });
}

function revisionTag(revision: number): string {
  requireCondition(Number.isSafeInteger(revision) && revision >= 1, 'Invalid trip revision.');
  return '"v' + revision + '"';
}

@Injectable()
export class HttpTripRepository extends TripRepository {
  private readonly http = inject(HttpClient);
  private readonly timeoutMs = inject(TRIP_REQUEST_TIMEOUT);

  private send<T>(request: Observable<T>): Promise<T> {
    return sendHttpRequest(request, this.timeoutMs);
  }

  override async list(): Promise<TripListing> {
    const data = await this.send(this.http.get<unknown>(tripsUrl)).catch((error: unknown) => {
      throw requestError(error);
    });
    return decode(() => {
      const body = record(data);
      const rows = body['trips'];
      const unreadableCount = body['unreadableCount'];
      requireCondition(Array.isArray(rows), 'Invalid trip list.');
      requireCondition(
        typeof unreadableCount === 'number' &&
          Number.isSafeInteger(unreadableCount) &&
          unreadableCount >= 0,
        'Invalid unreadable trip count.',
      );
      const trips = rows.map(parseCatalogEntry);
      requireCondition(
        new Set(trips.map(({ id }) => id)).size === trips.length,
        'Duplicate trip ID.',
      );
      trips.sort(
        (left, right) => left.title.localeCompare(right.title) || left.id.localeCompare(right.id),
      );
      return immutable({ trips, unreadableCount });
    });
  }

  override async load(id: TripId): Promise<StoredTrip | null> {
    const url = tripsUrl + '/' + tripId(id);
    let data: unknown;
    try {
      data = await this.send(this.http.get<unknown>(url));
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) return null;
      throw requestError(error);
    }
    return storedTrip(data, id);
  }

  override async save(trip: Trip, expectedRevision: number | null): Promise<StoredTrip> {
    const validated = parseTrip(trip);
    const headers: Record<string, string> =
      expectedRevision === null
        ? { 'If-None-Match': '*' }
        : { 'If-Match': revisionTag(expectedRevision) };
    const data = await this.send(
      this.http.put<unknown>(tripsUrl + '/' + validated.id, validated, { headers }),
    ).catch((error: unknown) => {
      throw requestError(error);
    });
    return storedTrip(data, validated.id);
  }

  override async delete(id: TripId, expectedRevision?: number): Promise<void> {
    const url = tripsUrl + '/' + tripId(id);
    const options =
      expectedRevision === undefined
        ? {}
        : { headers: { 'If-Match': revisionTag(expectedRevision) } };
    await this.send(this.http.delete<void>(url, options)).catch((error: unknown) => {
      throw requestError(error);
    });
  }
}
