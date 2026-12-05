import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { User, parseCredentials } from '../../src/app/core/domain/account';
import { AppError } from '../../src/app/core/domain/errors';
import { RateLimiter } from '../auth/rate-limit';
import { AccountStore, SESSION_TTL_MS } from '../db/account-store';
import { HttpError } from '../http-error';

export const SESSION_COOKIE = 'tp_session';
const WINDOW_15_MIN = 15 * 60 * 1000;

export interface AuthLimits {
  readonly loginPerUser: number;
  readonly loginPerAddress: number;
  readonly registerPerAddress: number;
}
export const DEFAULT_LIMITS: AuthLimits = {
  loginPerUser: 5,
  loginPerAddress: 20,
  registerPerAddress: 10,
};

function setSessionCookie(reply: FastifyReply, token: string): void {
  // No Secure flag: the app is served over plain HTTP on loopback. Public hosting must add it.
  reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'strict',
    path: '/',
    maxAge: SESSION_TTL_MS / 1000,
  });
}

/** Resolves the signed-in user from the session cookie, re-sending the cookie when extended. */
export function sessionUser(
  accounts: AccountStore,
  request: FastifyRequest,
  reply: FastifyReply,
): User | null {
  const token = request.cookies[SESSION_COOKIE];
  if (!token) return null;
  const session = accounts.findSession(token);
  if (!session) {
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return null;
  }
  if (session.refreshed) setSessionCookie(reply, token);
  return session.user;
}

export function requireUser(
  accounts: AccountStore,
  request: FastifyRequest,
  reply: FastifyReply,
): User {
  const user = sessionUser(accounts, request, reply);
  if (!user) throw new AppError('unauthenticated', 'Sign in to continue.');
  return user;
}

export function registerAuthRoutes(
  app: FastifyInstance,
  accounts: AccountStore,
  limits: AuthLimits = DEFAULT_LIMITS,
): void {
  const loginByUser = new RateLimiter(limits.loginPerUser, WINDOW_15_MIN);
  const loginByAddress = new RateLimiter(limits.loginPerAddress, WINDOW_15_MIN);
  const registerByAddress = new RateLimiter(limits.registerPerAddress, 4 * WINDOW_15_MIN);
  const tooMany = () =>
    new HttpError(429, 'rate-limited', 'Too many attempts. Wait a few minutes and try again.');

  app.post('/auth/register', async (request, reply) => {
    if (registerByAddress.blocked(request.ip)) throw tooMany();
    registerByAddress.record(request.ip);
    const credentials = parseCredentials(request.body, 'register');
    let user: User;
    try {
      user = await accounts.register(credentials);
    } catch (error) {
      if (error instanceof AppError && error.code === 'conflict')
        throw new HttpError(409, 'username-taken', 'That username is taken.');
      throw error;
    }
    setSessionCookie(reply, accounts.createSession(user));
    return reply.code(201).send({ user });
  });

  app.post('/auth/login', async (request, reply) => {
    const credentials = parseCredentials(request.body, 'login');
    const name = credentials.username.toLowerCase();
    if (loginByUser.blocked(name) || loginByAddress.blocked(request.ip)) throw tooMany();
    const user = await accounts.verify(credentials);
    if (!user) {
      loginByUser.record(name);
      loginByAddress.record(request.ip);
      throw new HttpError(401, 'invalid-credentials', 'Wrong username or password.');
    }
    loginByUser.reset(name);
    setSessionCookie(reply, accounts.createSession(user));
    return { user };
  });

  app.post('/auth/logout', async (request, reply) => {
    const token = request.cookies[SESSION_COOKIE];
    if (token) accounts.deleteSession(token);
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return reply.code(204).send();
  });

  app.get('/auth/me', async (request, reply) => ({
    user: requireUser(accounts, request, reply),
  }));
}
