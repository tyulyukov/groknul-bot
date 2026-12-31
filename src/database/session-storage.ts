import type { Database as Sqlite } from 'bun:sqlite';
import type { StorageAdapter } from 'grammy';

export const sqliteSessions = <T>(db: Sqlite): StorageAdapter<T> => ({
  read(key) {
    const row = db
      .query<
        { value: string },
        [string]
      >('SELECT value FROM sessions WHERE key = ?')
      .get(key);
    return row ? (JSON.parse(row.value) as T) : undefined;
  },
  write(key, value) {
    db.query(
      `INSERT INTO sessions (key, value) VALUES (?, ?)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
    ).run(key, JSON.stringify(value));
  },
  delete(key) {
    db.query('DELETE FROM sessions WHERE key = ?').run(key);
  },
});
