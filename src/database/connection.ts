import { Database as Sqlite } from 'bun:sqlite';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { config } from '../common/config.js';
import logger from '../common/logger.js';

export type Row = Record<string, string | number | null>;

export const newId = (): string => randomBytes(12).toString('hex');

export const toMs = (date?: Date | null): number | null =>
  date ? new Date(date).getTime() : null;

export const toDate = (ms: Row[string]): Date | undefined =>
  typeof ms === 'number' ? new Date(ms) : undefined;

export const toJson = (value: unknown): string | null =>
  value == null ? null : JSON.stringify(value);

export const openDatabase = (path: string): Sqlite => {
  const db = new Sqlite(path, { create: true, strict: true });
  db.run('PRAGMA journal_mode = WAL');
  db.run('PRAGMA synchronous = FULL');
  db.run('PRAGMA busy_timeout = 5000');
  db.run(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  return db;
};

class DatabaseConnection {
  private db: Sqlite | null = null;

  async connect(): Promise<Sqlite> {
    if (this.db) return this.db;

    const db = openDatabase(config.database.path);
    const { user_version: imported } = db
      .query('PRAGMA user_version')
      .get() as { user_version: number };

    if (config.database.importMongoUri && !imported) {
      const { importMongo } = await import('./import-mongo.js');
      await importMongo(db, config.database.importMongoUri);
    }

    this.db = db;
    logger.info('Opened SQLite database');
    return db;
  }

  async disconnect(): Promise<void> {
    this.db?.close();
    this.db = null;
  }

  getDb(): Sqlite {
    if (!this.db) {
      throw new Error('Database not connected. Call connect() first.');
    }
    return this.db;
  }
}

export const databaseConnection = new DatabaseConnection();
