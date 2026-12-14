import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { createMockDb } from './mock-db.ts';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
  var _mockDrizzleDb: NodePgDatabase<typeof schema> | undefined;
}

const hasSqlConfig = Boolean(process.env['SQL_HOST']);

export const createPool = () => {
  if (!hasSqlConfig) return undefined;
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env['SQL_HOST'],
      user: process.env['SQL_USER'],
      password: process.env['SQL_PASSWORD'],
      database: process.env['SQL_DB_NAME'],
      max: 10,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

export const pool = createPool();

function initDb(): NodePgDatabase<typeof schema> {
  if (pool) {
    return drizzle(pool, { schema });
  }
  if (!global._mockDrizzleDb) {
    console.warn('[AI Studio] SQL_HOST not configured — using in-memory database mock');
    global._mockDrizzleDb = createMockDb() as unknown as NodePgDatabase<typeof schema>;
  }
  return global._mockDrizzleDb;
}

export const db = initDb();
