import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import pg from 'pg';
import { config } from '../config.js';
import { POSTGRES_SCHEMA, SQLITE_SCHEMA } from './schema.js';

export type DbParam = string | number | boolean | null;

export interface DbClient {
  dialect: 'sqlite' | 'postgres';
  query<T = Record<string, unknown>>(sql: string, params?: DbParam[]): Promise<T[]>;
  queryOne<T = Record<string, unknown>>(sql: string, params?: DbParam[]): Promise<T | null>;
  execute(sql: string, params?: DbParam[]): Promise<{ changes: number }>;
  execRaw(sql: string): Promise<void>;
  withTransaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

function toPostgresPlaceholders(sql: string): string {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

function normalizeParamForSqlite(param: DbParam): string | number | null {
  if (typeof param === 'boolean') return param ? 1 : 0;
  return param;
}

class SqliteDb implements DbClient {
  dialect = 'sqlite' as const;
  private db: Database.Database;

  constructor(filePath: string) {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    this.db = new Database(filePath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
  }

  async query<T = Record<string, unknown>>(sql: string, params: DbParam[] = []): Promise<T[]> {
    const stmt = this.db.prepare(sql);
    return stmt.all(...params.map(normalizeParamForSqlite)) as T[];
  }

  async queryOne<T = Record<string, unknown>>(sql: string, params: DbParam[] = []): Promise<T | null> {
    const stmt = this.db.prepare(sql);
    const row = stmt.get(...params.map(normalizeParamForSqlite)) as T | undefined;
    return row ?? null;
  }

  async execute(sql: string, params: DbParam[] = []): Promise<{ changes: number }> {
    const stmt = this.db.prepare(sql);
    const res = stmt.run(...params.map(normalizeParamForSqlite));
    return { changes: res.changes };
  }

  async execRaw(sql: string): Promise<void> {
    this.db.exec(sql);
  }

  async withTransaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = await fn(this);
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // ignore rollback failure
      }
      throw err;
    }
  }

  async close(): Promise<void> {
    this.db.close();
  }
}

class PostgresDb implements DbClient {
  dialect = 'postgres' as const;
  private pool: pg.Pool;

  constructor(connectionString: string) {
    const isLocal =
      connectionString.includes('localhost') || connectionString.includes('127.0.0.1');
    this.pool = new pg.Pool({
      connectionString,
      ssl: isLocal ? false : { rejectUnauthorized: false },
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
    // Prevent idle connection drops (e.g. serverless Postgres suspend) from crashing Node.
    this.pool.on('error', (err) => {
      console.error('[DB] Unexpected PostgreSQL pool error:', err.message);
    });
  }

  async query<T = Record<string, unknown>>(sql: string, params: DbParam[] = []): Promise<T[]> {
    const res = await this.pool.query(toPostgresPlaceholders(sql), params);
    return res.rows as T[];
  }

  async queryOne<T = Record<string, unknown>>(sql: string, params: DbParam[] = []): Promise<T | null> {
    const rows = await this.query<T>(sql, params);
    return rows[0] ?? null;
  }

  async execute(sql: string, params: DbParam[] = []): Promise<{ changes: number }> {
    const res = await this.pool.query(toPostgresPlaceholders(sql), params);
    return { changes: res.rowCount ?? 0 };
  }

  async execRaw(sql: string): Promise<void> {
    await this.pool.query(sql);
  }

  async withTransaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    const tx: DbClient = {
      dialect: 'postgres',
      async query<R = Record<string, unknown>>(sql: string, params: DbParam[] = []): Promise<R[]> {
        const res = await client.query(toPostgresPlaceholders(sql), params);
        return res.rows as R[];
      },
      async queryOne<R = Record<string, unknown>>(sql: string, params: DbParam[] = []): Promise<R | null> {
        const res = await client.query(toPostgresPlaceholders(sql), params);
        return (res.rows[0] as R | undefined) ?? null;
      },
      async execute(sql: string, params: DbParam[] = []): Promise<{ changes: number }> {
        const res = await client.query(toPostgresPlaceholders(sql), params);
        return { changes: res.rowCount ?? 0 };
      },
      async execRaw(sql: string): Promise<void> {
        await client.query(sql);
      },
      async withTransaction<R>(nested: (inner: DbClient) => Promise<R>): Promise<R> {
        return nested(tx);
      },
      async close(): Promise<void> {
        // managed by outer transaction
      },
    };
    try {
      await client.query('BEGIN');
      const result = await fn(tx);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      throw err;
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

let dbInstance: DbClient | null = null;

export async function getDb(): Promise<DbClient> {
  if (dbInstance) return dbInstance;
  if (config.databaseUrl && /^postgres(ql)?:\/\//i.test(config.databaseUrl)) {
    dbInstance = new PostgresDb(config.databaseUrl);
    await dbInstance.execRaw(POSTGRES_SCHEMA);
    try {
      await dbInstance.execRaw('ALTER TABLE user_session_constraints ADD COLUMN IF NOT EXISTS expires_at TEXT');
    } catch {
      // ignore
    }
    console.log('[DB] Connected to PostgreSQL');
  } else {
    dbInstance = new SqliteDb(config.sqlitePath);
    await dbInstance.execRaw(SQLITE_SCHEMA);
    // Safe additive migration for existing SQLite files created before expires_at existed.
    try {
      await dbInstance.execRaw('ALTER TABLE user_session_constraints ADD COLUMN expires_at TEXT');
    } catch {
      // column already exists
    }
    console.log(`[DB] Connected to SQLite (${config.sqlitePath})`);
  }
  return dbInstance;
}

export async function setDbForTest(customDb: DbClient | null): Promise<void> {
  if (dbInstance && dbInstance !== customDb) {
    await dbInstance.close();
  }
  dbInstance = customDb;
}

export async function createInMemorySqliteDb(): Promise<DbClient> {
  const client = new SqliteDb(':memory:');
  await client.execRaw(SQLITE_SCHEMA);
  return client;
}

export function boolVal(v: unknown): boolean {
  return v === true || v === 1 || v === '1' || v === 'true';
}
