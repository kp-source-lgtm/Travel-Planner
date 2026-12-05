import { DatabaseSync } from 'node:sqlite';

interface Migration {
  readonly version: number;
  readonly sql: string;
  /** Table rebuilds must run with foreign keys off (SQLite's documented 12-step procedure). */
  readonly rebuildsTables?: boolean;
}

/** Append new migrations; never edit one that has shipped. */
export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    sql: `
      CREATE TABLE trips (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        destination TEXT NOT NULL,
        time_zone TEXT NOT NULL,
        currency TEXT NOT NULL,
        budget_minor INTEGER NOT NULL CHECK (budget_minor >= 0),
        revision INTEGER NOT NULL CHECK (revision >= 1),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      ) STRICT;

      CREATE TABLE itinerary_days (
        trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
        id TEXT NOT NULL,
        date TEXT NOT NULL,
        title TEXT NOT NULL,
        PRIMARY KEY (trip_id, id),
        UNIQUE (trip_id, date)
      ) STRICT;

      CREATE TABLE activities (
        trip_id TEXT NOT NULL,
        id TEXT NOT NULL,
        day_id TEXT NOT NULL,
        title TEXT NOT NULL,
        time TEXT NOT NULL,
        category TEXT NOT NULL,
        cost_minor INTEGER NOT NULL CHECK (cost_minor >= 0),
        position INTEGER NOT NULL CHECK (position >= 0),
        travel_mode TEXT,
        notes TEXT,
        place_name TEXT,
        place_address TEXT,
        place_id TEXT,
        latitude REAL,
        longitude REAL,
        PRIMARY KEY (trip_id, id),
        UNIQUE (trip_id, day_id, position),
        FOREIGN KEY (trip_id, day_id) REFERENCES itinerary_days(trip_id, id) ON DELETE CASCADE,
        CHECK ((latitude IS NULL) = (longitude IS NULL)),
        CHECK (place_name IS NOT NULL OR
               (place_address IS NULL AND place_id IS NULL AND latitude IS NULL))
      ) STRICT;
    `,
  },
  {
    version: 2,
    rebuildsTables: true,
    sql: `
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL
      ) STRICT;

      CREATE TABLE sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      ) STRICT;
      CREATE INDEX sessions_by_user ON sessions(user_id);

      -- Trip ids are unique per owner. owner_id '' marks trips saved before accounts existed;
      -- the first account to register claims them.
      CREATE TABLE trips_v2 (
        owner_id TEXT NOT NULL,
        id TEXT NOT NULL,
        title TEXT NOT NULL,
        destination TEXT NOT NULL,
        time_zone TEXT NOT NULL,
        currency TEXT NOT NULL,
        budget_minor INTEGER NOT NULL CHECK (budget_minor >= 0),
        revision INTEGER NOT NULL CHECK (revision >= 1),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (owner_id, id)
      ) STRICT;

      CREATE TABLE itinerary_days_v2 (
        owner_id TEXT NOT NULL,
        trip_id TEXT NOT NULL,
        id TEXT NOT NULL,
        date TEXT NOT NULL,
        title TEXT NOT NULL,
        PRIMARY KEY (owner_id, trip_id, id),
        UNIQUE (owner_id, trip_id, date),
        FOREIGN KEY (owner_id, trip_id) REFERENCES trips(owner_id, id)
          ON DELETE CASCADE ON UPDATE CASCADE
      ) STRICT;

      CREATE TABLE activities_v2 (
        owner_id TEXT NOT NULL,
        trip_id TEXT NOT NULL,
        id TEXT NOT NULL,
        day_id TEXT NOT NULL,
        title TEXT NOT NULL,
        time TEXT NOT NULL,
        category TEXT NOT NULL,
        cost_minor INTEGER NOT NULL CHECK (cost_minor >= 0),
        position INTEGER NOT NULL CHECK (position >= 0),
        travel_mode TEXT,
        notes TEXT,
        place_name TEXT,
        place_address TEXT,
        place_id TEXT,
        latitude REAL,
        longitude REAL,
        PRIMARY KEY (owner_id, trip_id, id),
        UNIQUE (owner_id, trip_id, day_id, position),
        FOREIGN KEY (owner_id, trip_id, day_id)
          REFERENCES itinerary_days(owner_id, trip_id, id) ON DELETE CASCADE ON UPDATE CASCADE,
        CHECK ((latitude IS NULL) = (longitude IS NULL)),
        CHECK (place_name IS NOT NULL OR
               (place_address IS NULL AND place_id IS NULL AND latitude IS NULL))
      ) STRICT;

      INSERT INTO trips_v2
        SELECT '', id, title, destination, time_zone, currency, budget_minor, revision,
               created_at, updated_at
        FROM trips;
      INSERT INTO itinerary_days_v2 SELECT '', trip_id, id, date, title FROM itinerary_days;
      INSERT INTO activities_v2
        SELECT '', trip_id, id, day_id, title, time, category, cost_minor, position, travel_mode,
               notes, place_name, place_address, place_id, latitude, longitude
        FROM activities;

      DROP TABLE activities;
      DROP TABLE itinerary_days;
      DROP TABLE trips;
      ALTER TABLE trips_v2 RENAME TO trips;
      ALTER TABLE itinerary_days_v2 RENAME TO itinerary_days;
      ALTER TABLE activities_v2 RENAME TO activities;
    `,
  },
];

export function migrate(db: DatabaseSync, migrations: readonly Migration[] = MIGRATIONS): number {
  db.exec(
    'CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL) STRICT',
  );
  const row = db.prepare('SELECT MAX(version) AS version FROM schema_migrations').get();
  const current = typeof row?.['version'] === 'number' ? row['version'] : 0;
  const latest = migrations.at(-1)?.version ?? 0;
  if (current > latest)
    throw new Error(
      `Database schema version ${current} is newer than this server supports (${latest}).`,
    );
  for (const migration of migrations) {
    if (migration.version <= current) continue;
    // PRAGMA foreign_keys is a no-op inside a transaction, so it is switched around it.
    if (migration.rebuildsTables) db.exec('PRAGMA foreign_keys = OFF');
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(migration.sql);
      if (migration.rebuildsTables && db.prepare('PRAGMA foreign_key_check').all().length > 0)
        throw new Error(`Migration ${migration.version} left rows with broken foreign keys.`);
      db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(
        migration.version,
        new Date().toISOString(),
      );
      db.exec('COMMIT');
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw error;
    } finally {
      if (migration.rebuildsTables) db.exec('PRAGMA foreign_keys = ON');
    }
  }
  return latest;
}
