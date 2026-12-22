import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';
import type { DatabaseAdapter, QueryResult, SqlParam } from './adapter.js';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');

function normalizeSql(sql: string): string {
  // Convert Postgres $1, $2 placeholders to SQLite ? placeholders
  return sql.replace(/\$(\d+)/g, '?');
}

export class SqliteAdapter implements DatabaseAdapter {
  readonly dialect = 'sqlite' as const;
  private db: DatabaseSyncType;
  private inTransaction = false;

  constructor(filePath: string) {
    if (filePath !== ':memory:') {
      const dir = path.dirname(path.resolve(filePath));
      mkdirSync(dir, { recursive: true });
    }
    this.db = new DatabaseSync(filePath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
  }

  async query<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<QueryResult<T>> {
    const stmt = this.db.prepare(normalizeSql(sql));
    const rows = stmt.all(...params) as unknown as T[];
    return { rows, rowCount: rows.length };
  }

  async execute(sql: string, params: SqlParam[] = []): Promise<{ changes: number }> {
    const stmt = this.db.prepare(normalizeSql(sql));
    const result = stmt.run(...params);
    return { changes: Number(result.changes ?? 0) };
  }

  async execScript(sql: string): Promise<void> {
    this.db.exec(sql);
  }

  async withTransaction<T>(fn: (tx: DatabaseAdapter) => Promise<T>): Promise<T> {
    if (this.inTransaction) {
      return fn(this);
    }
    this.inTransaction = true;
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const result = await fn(this);
      this.db.exec('COMMIT;');
      return result;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK;');
      } catch {
        // Ignore rollback errors if connection already closed
      }
      throw err;
    } finally {
      this.inTransaction = false;
    }
  }

  async close(): Promise<void> {
    this.db.close();
  }
}
