import { DatabaseSync } from 'node:sqlite';

interface Migration {
  readonly version: number;
  readonly sql: string;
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
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(migration.sql);
      db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(
        migration.version,
        new Date().toISOString(),
      );
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  return latest;
}
