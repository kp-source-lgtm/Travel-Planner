import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { AppError } from '../../src/app/core/domain/errors';
import { tripId } from '../../src/app/core/domain/primitives';
import { parseTrip } from '../../src/app/core/domain/trip-validation';
import { HttpError } from '../http-error';
import { AccountStore } from '../db/account-store';
import { SqliteTripStore } from '../db/sqlite-trip-store';
import { requireUser } from './auth';

type TripRequest = FastifyRequest<{ Params: { tripId: string } }>;

const ETAG = /^"v([1-9]\d{0,15})"$/;

export function etag(revision: number): string {
  return '"v' + revision + '"';
}
function header(request: FastifyRequest, name: string): string | undefined {
  const value = request.headers[name];
  return Array.isArray(value) ? value.join(', ') : value;
}
function parseIfMatch(value: string): number {
  const match = ETAG.exec(value.trim());
  const revision = match ? Number(match[1]) : NaN;
  if (!Number.isSafeInteger(revision))
    throw new HttpError(400, 'validation', 'If-Match must look like "v<revision>".');
  return revision;
}

export function registerTripRoutes(
  app: FastifyInstance,
  store: SqliteTripStore,
  accounts: AccountStore,
): void {
  const owner = (request: FastifyRequest, reply: FastifyReply): string => {
    const user = requireUser(accounts, request, reply);
    // A tab that still shows another account must not act on this one (cross-tab sign-in).
    const expected = header(request, 'x-expected-user');
    if (expected !== undefined && expected !== user.id)
      throw new AppError(
        'unauthenticated',
        'You signed in as a different account in another tab. Sign in again to continue.',
      );
    return user.id;
  };

  app.get('/trips', async (request, reply) => store.list(owner(request, reply)));

  app.get('/trips/:tripId', async (request: TripRequest, reply: FastifyReply) => {
    const ownerId = owner(request, reply);
    const stored = store.load(ownerId, tripId(request.params.tripId));
    if (!stored) throw new HttpError(404, 'not-found', 'Trip not found.');
    return reply.header('ETag', etag(stored.revision)).send(stored);
  });

  app.put('/trips/:tripId', async (request: TripRequest, reply: FastifyReply) => {
    const ownerId = owner(request, reply);
    const id = tripId(request.params.tripId);
    const ifMatch = header(request, 'if-match');
    const ifNoneMatch = header(request, 'if-none-match');
    if ((ifMatch === undefined) === (ifNoneMatch === undefined))
      throw new HttpError(
        428,
        'precondition-required',
        'Send If-Match: "v<revision>" to update or If-None-Match: * to create.',
      );
    if (ifNoneMatch !== undefined && ifNoneMatch.trim() !== '*')
      throw new HttpError(400, 'validation', 'If-None-Match must be * when creating a trip.');
    const expectedRevision = ifMatch === undefined ? null : parseIfMatch(ifMatch);
    const trip = parseTrip(request.body);
    if (trip.id !== id)
      throw new HttpError(400, 'validation', 'The trip id does not match the request URL.');
    const stored = store.save(ownerId, trip, expectedRevision);
    return reply
      .code(expectedRevision === null ? 201 : 200)
      .header('ETag', etag(stored.revision))
      .send(stored);
  });

  app.delete('/trips/:tripId', async (request: TripRequest, reply: FastifyReply) => {
    const ownerId = owner(request, reply);
    const id = tripId(request.params.tripId);
    const ifMatch = header(request, 'if-match');
    store.delete(ownerId, id, ifMatch === undefined ? undefined : parseIfMatch(ifMatch));
    return reply.code(204).send();
  });
}
