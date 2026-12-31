import type { Database as Sqlite } from 'bun:sqlite';

export const CODEX_AUTH_DOCUMENT_ID = 'codex-oauth';

export class CodexAuthModel {
  private cached: Record<string, unknown> | null = null;

  constructor(private db: Sqlite) {}

  async get(): Promise<Record<string, unknown> | null> {
    const row = this.db
      .query<
        { data: string },
        [string]
      >('SELECT data FROM codex_auth WHERE id = ?')
      .get(CODEX_AUTH_DOCUMENT_ID);
    this.cached = row ? JSON.parse(row.data) : null;
    return this.cached;
  }

  getCached(): Record<string, unknown> | null {
    return this.cached;
  }

  async save(data: Record<string, unknown>): Promise<void> {
    this.db
      .query(
        `INSERT INTO codex_auth (id, data, updated_at) VALUES (?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           data = excluded.data, updated_at = excluded.updated_at`,
      )
      .run(CODEX_AUTH_DOCUMENT_ID, JSON.stringify(data), Date.now());
    this.cached = data;
  }

  async delete(): Promise<boolean> {
    const { changes } = this.db
      .query('DELETE FROM codex_auth WHERE id = ?')
      .run(CODEX_AUTH_DOCUMENT_ID);
    this.cached = null;
    return changes === 1;
  }
}
