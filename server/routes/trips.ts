import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { tripId } from '../../src/app/core/domain/primitives';
import { parseTrip } from '../../src/app/core/domain/trip-validation';
import { HttpError } from '../http-error';
import { SqliteTripStore } from '../db/sqlite-trip-store';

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

export function registerTripRoutes(app: FastifyInstance, store: SqliteTripStore): void {
  app.get('/trips', async () => store.list());

  app.get('/trips/:tripId', async (request: TripRequest, reply: FastifyReply) => {
    const stored = store.load(tripId(request.params.tripId));
    if (!stored) throw new HttpError(404, 'not-found', 'Trip not found.');
    return reply.header('ETag', etag(stored.revision)).send(stored);
  });

  app.put('/trips/:tripId', async (request: TripRequest, reply: FastifyReply) => {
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
    const stored = store.save(trip, expectedRevision);
    return reply
      .code(expectedRevision === null ? 201 : 200)
      .header('ETag', etag(stored.revision))
      .send(stored);
  });

  app.delete('/trips/:tripId', async (request: TripRequest, reply: FastifyReply) => {
    const id = tripId(request.params.tripId);
    const ifMatch = header(request, 'if-match');
    store.delete(id, ifMatch === undefined ? undefined : parseIfMatch(ifMatch));
    return reply.code(204).send();
  });
}
