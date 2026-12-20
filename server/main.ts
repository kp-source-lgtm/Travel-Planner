import { resolve } from 'node:path';
import { buildApp } from './app';
import { authLimitsFromEnv, listenHostFromEnv } from './config';
import { AccountStore } from './db/account-store';
import { openDatabase } from './db/connection';
import { SqliteTripStore } from './db/sqlite-trip-store';

const location = resolve(process.env['TRIPS_DB'] ?? 'data/travel-planner.db');
// Accounts are local and the session cookie is not Secure over plain HTTP: loopback by default.
// Only the container image widens this (see listenHostFromEnv).
const host = listenHostFromEnv(process.env);
const port = Number(process.env['PORT'] ?? 3000);
const limits = authLimitsFromEnv(process.env);

const db = openDatabase(location);
const accounts = new AccountStore(db);
accounts.purgeExpiredSessions();
const app = buildApp({
  store: new SqliteTripStore(db),
  accounts,
  limits,
  logger: { level: 'info' },
});

let closing = false;
async function shutdown(signal: string): Promise<void> {
  if (closing) return;
  closing = true;
  app.log.info({ signal }, 'Shutting down');
  try {
    await app.close();
  } finally {
    db.close();
    process.exit(0);
  }
}
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

app.listen({ host, port }).then(
  () => app.log.info({ database: location }, 'Trip API ready'),
  (error: unknown) => {
    app.log.error(error);
    db.close();
    process.exit(1);
  },
);
