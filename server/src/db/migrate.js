import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { pool } from '../config/db.js';






// ============================================================================
// LOCK SO TWO SERVERS DO NOT MIGRATE TOGETHER
// ============================================================================
// Arbitrary fixed key for the session-level migration advisory lock so two
// instances booting concurrently serialize migrations instead of racing.
export const MIGRATE_LOCK_ID = 94102348;






// ============================================================================
// RUN EVERY NEW .SQL FILE ONCE
// ============================================================================
/**
 * Minimal migration runner.
 * Add SQL files in server/src/db/migrations/ named 001_init.sql, 002_....sql
 * They run once each, tracked in schema_migrations.
 */
// To change the database: never edit an old migration, it will not run again. Add a new file with
// the next number (026_my_change.sql) in the migrations folder and run the migrate script.
export async function runMigrations({
  dbPool = pool,
  migrationsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations'),
  fsModule = fs,
  endPool = true,
} = {}) {
  const client = await dbPool.connect();
  let locked = false;
  let failed = false;
  const applied = [];

  try {
    // Lock: when two servers start together, only one runs the migrations.
    await client.query('SELECT pg_advisory_lock($1)', [MIGRATE_LOCK_ID]);
    locked = true;

    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);

    // All .sql files, in the order of their number.
    let files = [];

    try {
      files = (await fsModule.readdir(migrationsDir)).filter((f) => f.endsWith('.sql')).sort();
    } catch (err) {
      if (err?.code === 'ENOENT') {
        console.log('[migrate] no migrations directory yet');
      } else {
        throw err;
      }
    }

    // Do this for every file in `files`.
    for (const file of files) {
      const { rows } = await client.query('SELECT 1 FROM schema_migrations WHERE id = $1', [file]);
      if (rows.length) continue;
      const sql = await fsModule.readFile(path.join(migrationsDir, file), 'utf8');

      try {
        // Start a transaction: everything until COMMIT is saved together, or not at all.
        await client.query('BEGIN');
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (id) VALUES ($1)', [file]);

        // Everything worked: save it.
        await client.query('COMMIT');
        applied.push(file);
        console.log(`[migrate] applied ${file}`);
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        console.error(`[migrate] failed ${file}`, err);
        failed = true;
        process.exitCode = 1;
        break;
      }
    }
  } finally {
    if (locked) {
      await client.query('SELECT pg_advisory_unlock($1)', [MIGRATE_LOCK_ID]).catch(() => {});
    }
    client.release();
    if (endPool) {
      await dbPool.end();
    }
  }

  return { applied, failed };
}






// ============================================================================
// RUN FROM THE COMMAND LINE
// ============================================================================
// This part runs only when the file is started directly, not when another file imports it.
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);




if (isMain) {
  runMigrations().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
