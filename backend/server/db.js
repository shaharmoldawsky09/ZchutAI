// A long-running Node server, so node-postgres over TCP with the pooled connection string.
import pg from 'pg';

export const pool = new pg.Pool({
  // verify-full keeps today's certificate checks and silences pg's sslmode warning.
  connectionString: process.env.DATABASE_URL.replace('sslmode=require', 'sslmode=verify-full'),
  max: 5,
});
// An idle connection dropped by scale-to-zero must not crash the server.
pool.on('error', (err) => console.error('Postgres pool error:', err.message));
