import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { DatabaseSync, StatementSync } from 'node:sqlite';
import { Credentials, User } from '../../src/app/core/domain/account';
import { AppError } from '../../src/app/core/domain/errors';
import { immutable } from '../../src/app/core/domain/primitives';
import { DUMMY_HASH, hashPassword, verifyPassword } from '../auth/password';

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** Sessions with less than this left are extended on use. */
export const SESSION_REFRESH_MS = 15 * 24 * 60 * 60 * 1000;

export interface Session {
  readonly user: User;
  /** Set when the expiry was extended, so the cookie should be re-sent. */
  readonly refreshed: boolean;
}

function digest(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Users and sessions. Password hashing is async and always happens outside transactions. */
export class AccountStore {
  private readonly statements: Record<
    | 'countUsers'
    | 'userByName'
    | 'insertUser'
    | 'claimTrips'
    | 'setPassword'
    | 'insertSession'
    | 'session'
    | 'extendSession'
    | 'deleteSession'
    | 'deleteUserSessions'
    | 'purgeSessions',
    StatementSync
  >;

  constructor(
    private readonly db: DatabaseSync,
    private readonly now: () => number = Date.now,
  ) {
    const prepare = (sql: string) => db.prepare(sql);
    this.statements = {
      countUsers: prepare('SELECT COUNT(*) AS n FROM users'),
      userByName: prepare('SELECT id, username, password_hash FROM users WHERE username = ?'),
      insertUser: prepare(
        'INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, ?)',
      ),
      claimTrips: prepare("UPDATE trips SET owner_id = ? WHERE owner_id = ''"),
      setPassword: prepare('UPDATE users SET password_hash = ? WHERE id = ?'),
      insertSession: prepare(
        'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
      ),
      session: prepare(`
        SELECT u.id, u.username, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ?`),
      extendSession: prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?'),
      deleteSession: prepare('DELETE FROM sessions WHERE token_hash = ?'),
      deleteUserSessions: prepare('DELETE FROM sessions WHERE user_id = ?'),
      purgeSessions: prepare('DELETE FROM sessions WHERE expires_at <= ?'),
    };
  }

  /** The first account also claims every trip saved before accounts existed. */
  async register(credentials: Credentials): Promise<User> {
    const passwordHash = await hashPassword(credentials.password);
    return this.transaction(() => {
      if (this.statements.userByName.get(credentials.username))
        throw new AppError('conflict', 'That username is taken.');
      const first = Number(this.statements.countUsers.get()?.['n']) === 0;
      const user = immutable({ id: randomUUID(), username: credentials.username });
      this.statements.insertUser.run(user.id, user.username, passwordHash, this.iso());
      if (first) this.statements.claimTrips.run(user.id);
      return user;
    });
  }

  /** Resolves null for an unknown user or a wrong password, taking about the same time for both. */
  async verify(credentials: Credentials): Promise<User | null> {
    const row = this.statements.userByName.get(credentials.username);
    const stored = typeof row?.['password_hash'] === 'string' ? row['password_hash'] : DUMMY_HASH;
    const valid = await verifyPassword(credentials.password, stored);
    return row && valid
      ? immutable({ id: String(row['id']), username: String(row['username']) })
      : null;
  }

  /** Replaces a password and signs the user out everywhere. Returns false for an unknown user. */
  async resetPassword(username: string, password: string): Promise<boolean> {
    const passwordHash = await hashPassword(password);
    return this.transaction(() => {
      const row = this.statements.userByName.get(username);
      if (!row) return false;
      this.statements.setPassword.run(passwordHash, String(row['id']));
      this.statements.deleteUserSessions.run(String(row['id']));
      return true;
    });
  }

  createSession(user: User): string {
    const token = randomBytes(32).toString('base64url');
    this.statements.insertSession.run(
      digest(token),
      user.id,
      this.iso(),
      new Date(this.now() + SESSION_TTL_MS).toISOString(),
    );
    return token;
  }

  findSession(token: string): Session | null {
    const hash = digest(token);
    const row = this.statements.session.get(hash);
    if (!row) return null;
    const expiresAt = Date.parse(String(row['expires_at']));
    if (!(expiresAt > this.now())) {
      this.statements.deleteSession.run(hash);
      return null;
    }
    const refreshed = expiresAt - this.now() < SESSION_REFRESH_MS;
    if (refreshed)
      this.statements.extendSession.run(new Date(this.now() + SESSION_TTL_MS).toISOString(), hash);
    return immutable({
      user: { id: String(row['id']), username: String(row['username']) },
      refreshed,
    });
  }

  deleteSession(token: string): void {
    this.statements.deleteSession.run(digest(token));
  }

  purgeExpiredSessions(): number {
    return Number(this.statements.purgeSessions.run(this.iso()).changes);
  }

  private iso(): string {
    return new Date(this.now()).toISOString();
  }

  private transaction<T>(work: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      if (this.db.isTransaction) this.db.exec('ROLLBACK');
      throw error;
    }
  }
}
