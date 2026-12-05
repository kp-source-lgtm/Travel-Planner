import { FastifyInstance, InjectOptions } from 'fastify';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDemoTrip } from '../../src/app/core/data/demo-trip';
import { BODY_LIMIT, buildApp } from '../app';
import { AccountStore } from '../db/account-store';
import { openDatabase } from '../db/connection';
import { SqliteTripStore } from '../db/sqlite-trip-store';

describe('/api/trips', () => {
  let db: DatabaseSync;
  let app: FastifyInstance;
  const demo = createDemoTrip();
  const url = '/api/trips/' + demo.id;
  let cookie = '';
  const call = (options: InjectOptions) =>
    app.inject({ ...options, headers: { ...options.headers, cookie } });
  const create = () =>
    call({ method: 'PUT', url, headers: { 'if-none-match': '*' }, payload: demo });

  beforeEach(async () => {
    db = openDatabase(':memory:');
    app = buildApp({ store: new SqliteTripStore(db), accounts: new AccountStore(db) });
    const registered = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: 'amy', password: 'correct horse battery' },
    });
    cookie = 'tp_session=' + registered.cookies.find((c) => c.name === 'tp_session')?.value;
  });
  afterEach(async () => {
    await app.close();
    db.close();
  });

  it('reports health', async () => {
    const response = await call({ method: 'GET', url: '/api/health' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ok: true });
  });

  it('creates, reads, updates and lists trips with ETags and no caching', async () => {
    const created = await create();
    expect(created.statusCode).toBe(201);
    expect(created.headers['etag']).toBe('"v1"');
    expect(created.headers['cache-control']).toBe('no-store');
    expect(created.json()).toMatchObject({ revision: 1, trip: { id: demo.id } });

    const read = await call({ method: 'GET', url });
    expect(read.statusCode).toBe(200);
    expect(read.headers['etag']).toBe('"v1"');
    expect(read.headers['cache-control']).toBe('no-store');

    const updated = await call({
      method: 'PUT',
      url,
      headers: { 'if-match': '"v1"' },
      payload: { ...demo, title: 'Tokyo again' },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.headers['etag']).toBe('"v2"');
    expect(updated.json()).toMatchObject({ revision: 2, trip: { title: 'Tokyo again' } });

    const list = await call({ method: 'GET', url: '/api/trips' });
    expect(list.statusCode).toBe(200);
    expect(list.headers['cache-control']).toBe('no-store');
    expect(list.json()).toEqual({
      trips: [
        {
          id: demo.id,
          title: 'Tokyo again',
          destination: demo.destination,
          startDate: demo.days[0]?.date,
          endDate: demo.days.at(-1)?.date,
          dayCount: demo.days.length,
          revision: 2,
        },
      ],
      unreadableCount: 0,
    });
  });

  it('answers 412 for stale or duplicate writes and 404 for missing trips', async () => {
    await create();
    const duplicate = await create();
    expect(duplicate.statusCode).toBe(412);
    expect(duplicate.json()).toMatchObject({ code: 'conflict' });

    const stale = await call({
      method: 'PUT',
      url,
      headers: { 'if-match': '"v9"' },
      payload: demo,
    });
    expect(stale.statusCode).toBe(412);

    const missing = await call({ method: 'GET', url: '/api/trips/nope' });
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toEqual({ code: 'not-found', message: 'Trip not found.' });

    const updateMissing = await call({
      method: 'PUT',
      url: '/api/trips/' + 'ghost',
      headers: { 'if-match': '"v1"' },
      payload: { ...demo, id: 'ghost' },
    });
    expect(updateMissing.statusCode).toBe(404);
  });

  it('requires exactly one well-formed precondition on PUT', async () => {
    const none = await call({ method: 'PUT', url, payload: demo });
    expect(none.statusCode).toBe(428);
    expect(none.json()).toMatchObject({ code: 'precondition-required' });

    const both = await call({
      method: 'PUT',
      url,
      headers: { 'if-match': '"v1"', 'if-none-match': '*' },
      payload: demo,
    });
    expect(both.statusCode).toBe(428);

    for (const headers of [
      { 'if-match': 'v1' },
      { 'if-match': '"v0"' },
      { 'if-none-match': '"v1"' },
    ]) {
      const response = await call({ method: 'PUT', url, headers, payload: demo });
      expect(response.statusCode).toBe(400);
    }
  });

  it('rejects invalid trips, mismatched ids, malformed JSON and oversized bodies', async () => {
    const invalid = await call({
      method: 'PUT',
      url,
      headers: { 'if-none-match': '*' },
      payload: { ...demo, budgetMinor: -1 },
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json()).toMatchObject({ code: 'validation' });

    const mismatch = await call({
      method: 'PUT',
      url: '/api/trips/other',
      headers: { 'if-none-match': '*' },
      payload: demo,
    });
    expect(mismatch.statusCode).toBe(400);
    expect((await call({ method: 'GET', url: '/api/trips/other' })).statusCode).toBe(404);

    const malformed = await call({
      method: 'PUT',
      url,
      headers: { 'if-none-match': '*', 'content-type': 'application/json' },
      payload: '{"id":',
    });
    expect(malformed.statusCode).toBe(400);
    expect(malformed.json()).toMatchObject({ code: 'validation' });

    const huge = await call({
      method: 'PUT',
      url,
      headers: { 'if-none-match': '*', 'content-type': 'application/json' },
      payload: JSON.stringify({ ...demo, notes: 'x'.repeat(BODY_LIMIT) }),
    });
    expect(huge.statusCode).toBe(413);
    expect(huge.json()).toMatchObject({ code: 'payload-too-large' });

    const badId = await call({ method: 'GET', url: '/api/trips/bad%20id' });
    expect(badId.statusCode).toBe(400);
  });

  it('deletes with an optional If-Match and cascades child rows', async () => {
    await create();
    const stale = await call({ method: 'DELETE', url, headers: { 'if-match': '"v3"' } });
    expect(stale.statusCode).toBe(412);
    const removed = await call({ method: 'DELETE', url, headers: { 'if-match': '"v1"' } });
    expect(removed.statusCode).toBe(204);
    expect(db.prepare('SELECT COUNT(*) AS n FROM activities').get()).toEqual({ n: 0 });
    expect((await call({ method: 'DELETE', url })).statusCode).toBe(404);

    await create();
    expect((await call({ method: 'DELETE', url })).statusCode).toBe(204);
  });

  it('returns JSON 404s for unknown API routes', async () => {
    const response = await call({ method: 'GET', url: '/api/nothing' });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ code: 'not-found' });
  });
});
