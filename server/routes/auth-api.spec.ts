import { FastifyInstance, InjectOptions, LightMyRequestResponse } from 'fastify';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDemoTrip } from '../../src/app/core/data/demo-trip';
import { buildApp } from '../app';
import { AccountStore } from '../db/account-store';
import { openDatabase } from '../db/connection';
import { SqliteTripStore } from '../db/sqlite-trip-store';

const PASSWORD = 'correct horse battery';

describe('/api/auth and account scoping', () => {
  let db: DatabaseSync;
  let app: FastifyInstance;
  const session = (response: LightMyRequestResponse) =>
    'tp_session=' + response.cookies.find((c) => c.name === 'tp_session')?.value;
  const register = (username: string, password = PASSWORD) =>
    app.inject({ method: 'POST', url: '/api/auth/register', payload: { username, password } });
  const login = (username: string, password = PASSWORD) =>
    app.inject({ method: 'POST', url: '/api/auth/login', payload: { username, password } });
  const as = (cookie: string, options: InjectOptions) =>
    app.inject({ ...options, headers: { ...options.headers, cookie } });

  beforeEach(() => {
    db = openDatabase(':memory:');
    app = buildApp({
      store: new SqliteTripStore(db),
      accounts: new AccountStore(db),
      limits: { loginPerUser: 3, loginPerAddress: 6, registerPerAddress: 4 },
    });
  });
  afterEach(async () => {
    await app.close();
    db.close();
  });

  it('registers with a secure session cookie and reports the user', async () => {
    const response = await register(' amy ');
    expect(response.statusCode).toBe(201);
    const user = response.json().user;
    expect(user).toEqual({ id: expect.any(String), username: 'amy' });
    const cookie = response.cookies.find((c) => c.name === 'tp_session');
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Strict', path: '/' });
    expect(cookie?.maxAge).toBe(30 * 24 * 60 * 60);
    expect(cookie?.secure).toBeUndefined();

    const me = await as(session(response), { method: 'GET', url: '/api/auth/me' });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toEqual({ user });
  });

  it('rejects weak or duplicate registrations', async () => {
    expect((await register('amy', 'short')).statusCode).toBe(400);
    expect((await register('a', PASSWORD)).statusCode).toBe(400);
    await register('amy');
    const duplicate = await register('AMY');
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json()).toEqual({
      code: 'username-taken',
      message: 'That username is taken.',
    });
  });

  it('signs in and out, with identical errors for unknown users and wrong passwords', async () => {
    await register('amy');
    const ok = await login('AMY');
    expect(ok.statusCode).toBe(200);
    const cookie = session(ok);

    const wrong = await login('amy', 'not my password');
    const unknown = await login('nobody', 'not my password');
    expect(wrong.statusCode).toBe(401);
    expect(unknown.statusCode).toBe(401);
    expect(wrong.json()).toEqual(unknown.json());

    const out = await as(cookie, { method: 'POST', url: '/api/auth/logout' });
    expect(out.statusCode).toBe(204);
    expect(out.cookies.find((c) => c.name === 'tp_session')?.value).toBe('');
    expect((await as(cookie, { method: 'GET', url: '/api/auth/me' })).statusCode).toBe(401);
  });

  it('requires a session for every trip route', async () => {
    const demo = createDemoTrip();
    for (const options of [
      { method: 'GET', url: '/api/trips' },
      { method: 'GET', url: '/api/trips/tokyo-demo' },
      {
        method: 'PUT',
        url: '/api/trips/tokyo-demo',
        headers: { 'if-none-match': '*' },
        payload: demo,
      },
      { method: 'DELETE', url: '/api/trips/tokyo-demo' },
    ] as const) {
      const response = await as('tp_session=forged', options);
      expect(response.statusCode).toBe(401);
      expect(response.json()).toMatchObject({ code: 'unauthenticated' });
    }
    expect((await app.inject({ method: 'GET', url: '/api/auth/me' })).statusCode).toBe(401);
  });

  it('gives each user their own trips, including their own demo trip', async () => {
    const amy = session(await register('amy'));
    const ben = session(await register('ben'));
    const demo = createDemoTrip();
    const put = (cookie: string, title: string) =>
      as(cookie, {
        method: 'PUT',
        url: '/api/trips/tokyo-demo',
        headers: { 'if-none-match': '*' },
        payload: { ...demo, title },
      });
    expect((await put(amy, 'Amy in Tokyo')).statusCode).toBe(201);
    expect((await put(ben, 'Ben in Tokyo')).statusCode).toBe(201);

    const amyTrip = await as(amy, { method: 'GET', url: '/api/trips/tokyo-demo' });
    expect(amyTrip.json().trip.title).toBe('Amy in Tokyo');
    expect((await as(ben, { method: 'DELETE', url: '/api/trips/tokyo-demo' })).statusCode).toBe(
      204,
    );
    expect((await as(amy, { method: 'GET', url: '/api/trips/tokyo-demo' })).statusCode).toBe(200);
    expect((await as(ben, { method: 'GET', url: '/api/trips' })).json().trips).toEqual([]);
    expect((await as(amy, { method: 'GET', url: '/api/trips' })).json().trips).toHaveLength(1);
  });

  it('rate-limits repeated failed sign-ins and registrations', async () => {
    await register('amy');
    for (let attempt = 0; attempt < 3; attempt++)
      expect((await login('amy', 'not my password')).statusCode).toBe(401);
    const limited = await login('amy');
    expect(limited.statusCode).toBe(429);
    expect(limited.json()).toMatchObject({ code: 'rate-limited' });

    for (const name of ['bea', 'cal', 'dee']) expect((await register(name)).statusCode).toBe(201);
    expect((await register('eve')).statusCode).toBe(429);
  });

  it('refuses requests addressed to or coming from non-local hosts', async () => {
    const cookie = session(await register('amy'));
    const local = await as(cookie, {
      method: 'GET',
      url: '/api/trips',
      headers: { host: 'localhost:4200', origin: 'http://localhost:4200' },
    });
    expect(local.statusCode).toBe(200);
    for (const headers of [
      { host: 'evil.example' },
      { host: 'localhost:3000', origin: 'http://evil.example' },
      { host: 'localhost:3000', origin: 'null' },
      { host: '127.0.0.1.evil.example' },
    ]) {
      const response = await as(cookie, { method: 'DELETE', url: '/api/trips/x', headers });
      expect(response.statusCode).toBe(403);
      expect(response.json()).toMatchObject({ code: 'forbidden-host' });
    }
    expect(
      (await app.inject({ method: 'GET', url: '/api/health', headers: { host: '[::1]:3000' } }))
        .statusCode,
    ).toBe(200);
  });

  it('refuses trip requests from a tab that still expects another account', async () => {
    const amyResponse = await register('amy');
    const amyId = amyResponse.json().user.id;
    const ben = session(await register('ben'));
    const demo = createDemoTrip();
    const stale = await as(ben, {
      method: 'PUT',
      url: '/api/trips/tokyo-demo',
      headers: { 'if-none-match': '*', 'x-expected-user': amyId },
      payload: demo,
    });
    expect(stale.statusCode).toBe(401);
    expect(stale.json()).toMatchObject({ code: 'unauthenticated' });
    expect((await as(ben, { method: 'GET', url: '/api/trips' })).json().trips).toEqual([]);

    const benId = (await as(ben, { method: 'GET', url: '/api/auth/me' })).json().user.id;
    const current = await as(ben, {
      method: 'GET',
      url: '/api/trips',
      headers: { 'x-expected-user': benId },
    });
    expect(current.statusCode).toBe(200);
    const me = await as(ben, {
      method: 'GET',
      url: '/api/auth/me',
      headers: { 'x-expected-user': amyId },
    });
    expect(me.statusCode).toBe(200);
  });
});
