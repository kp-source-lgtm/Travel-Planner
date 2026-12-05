import cookie from '@fastify/cookie';
import Fastify, {
  FastifyError,
  FastifyInstance,
  FastifyReply,
  FastifyRequest,
  FastifyServerOptions,
} from 'fastify';
import { AppError, ErrorCode } from '../src/app/core/domain/errors';
import { AccountStore } from './db/account-store';
import { SqliteTripStore } from './db/sqlite-trip-store';
import { HttpError } from './http-error';
import { AuthLimits, registerAuthRoutes } from './routes/auth';
import { registerTripRoutes } from './routes/trips';

export const BODY_LIMIT = 2_097_152;

const STATUS: Readonly<Record<ErrorCode, number>> = {
  validation: 400,
  'not-found': 404,
  // Every store conflict is a failed If-Match / If-None-Match precondition.
  conflict: 412,
  storage: 500,
  'unsupported-version': 500,
  busy: 503,
  unauthenticated: 401,
};

export interface AppOptions {
  readonly store: SqliteTripStore;
  readonly accounts: AccountStore;
  readonly logger?: FastifyServerOptions['logger'];
  readonly limits?: AuthLimits;
}

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]']);
function hostname(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}
/**
 * DNS-rebinding and CSRF guard: the API answers only requests addressed to a loopback name, and
 * only from loopback pages when the browser says where the request came from.
 */
async function loopbackOnly(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const host = hostname('http://' + (request.headers.host ?? ''));
  const origin = request.headers.origin;
  const originHost = origin === undefined ? null : hostname(origin);
  if (
    host === null ||
    !LOCAL_HOSTNAMES.has(host) ||
    (origin !== undefined && (originHost === null || !LOCAL_HOSTNAMES.has(originHost)))
  ) {
    await reply
      .code(403)
      .send({ code: 'forbidden-host', message: 'This server only accepts local requests.' });
  }
}

/** Builds the API without listening, so tests can use app.inject(). */
export function buildApp(options: AppOptions): FastifyInstance {
  const app = Fastify({ bodyLimit: BODY_LIMIT, logger: options.logger ?? false });
  app.register(cookie);
  app.addHook('onRequest', loopbackOnly);

  app.addHook('onSend', async (request, reply) => {
    if (request.url.startsWith('/api/')) reply.header('Cache-Control', 'no-store');
  });

  app.setErrorHandler((error: FastifyError | Error, request, reply) => {
    if (error instanceof HttpError)
      return reply.code(error.status).send({ code: error.code, message: error.message });
    if (error instanceof AppError) {
      const status = STATUS[error.code];
      if (status >= 500) request.log.error(error);
      return reply.code(status).send({ code: error.code, message: error.message });
    }
    const statusCode = 'statusCode' in error ? error.statusCode : undefined;
    if (statusCode === 413)
      return reply
        .code(413)
        .send({ code: 'payload-too-large', message: 'The trip is too large to save.' });
    if (statusCode !== undefined && statusCode >= 400 && statusCode < 500)
      return reply
        .code(statusCode)
        .send({ code: 'validation', message: 'The request body is not valid JSON.' });
    request.log.error(error);
    return reply
      .code(500)
      .send({ code: 'storage', message: 'The server could not complete the request.' });
  });

  app.setNotFoundHandler((_request, reply) =>
    reply.code(404).send({ code: 'not-found', message: 'No such API route.' }),
  );

  app.get('/api/health', async () => ({ ok: true }));
  app.register(
    async (api) => {
      registerAuthRoutes(api, options.accounts, options.limits);
      registerTripRoutes(api, options.store, options.accounts);
    },
    { prefix: '/api' },
  );
  return app;
}
