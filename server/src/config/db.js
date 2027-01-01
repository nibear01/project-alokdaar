import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';






// ============================================================================
// LOAD SERVER/.ENV
// ============================================================================
const __dirname = path.dirname(fileURLToPath(import.meta.url));
// server/.env — load explicitly so cwd does not matter
dotenv.config({ path: path.join(__dirname, '../../.env') });
dotenv.config();

const { Pool } = pg;






// ============================================================================
// DATABASE CONNECTION POOL
// ============================================================================
// A pool keeps a few connections open and reuses them, because opening a new one each time is slow.
export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl:
    process.env.NODE_ENV === 'production' ||
    (process.env.DATABASE_URL || '').includes('neon.tech')
      ? { rejectUnauthorized: false }
      : false,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
});




pool.on('error', (err) => {
  console.error('[db] unexpected pool error', err);
});






// ============================================================================
// THE TWO WAYS TO TALK TO THE DATABASE
// ============================================================================
// query() is for one single statement. This is what most repository functions use.
export async function query(text, params) {
  return pool.query(text, params);
}




// CODE SEGMENT 327 - a transaction (several statements that must all work or all fail):
//          const client = await getClient(); BEGIN ... COMMIT, ROLLBACK in catch, client.release() in finally.
// getClient() gives one fixed connection. Always release() it, or the pool runs out of connections.
export async function getClient() {
  return pool.connect();
}
