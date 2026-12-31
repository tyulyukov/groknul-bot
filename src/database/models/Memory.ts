import type { Database as Sqlite } from 'bun:sqlite';
import { newId, toDate, type Row } from '../connection.js';

export interface Memory {
  _id?: string;
  chatTelegramId: number;
  addedByUserTelegramId: number;
  text: string;
  sourceMessageTelegramId?: number;
  createdAt: Date;
  updatedAt: Date;
}

const toMemory = (row: Row): Memory => ({
  _id: row.id as string,
  chatTelegramId: row.chat_telegram_id as number,
  addedByUserTelegramId: row.added_by_user_telegram_id as number,
  text: row.text as string,
  sourceMessageTelegramId:
    (row.source_message_telegram_id as number | null) ?? undefined,
  createdAt: toDate(row.created_at)!,
  updatedAt: toDate(row.updated_at)!,
});

export class MemoryModel {
  constructor(private db: Sqlite) {}

  async addMemory(
    doc: Omit<Memory, '_id' | 'createdAt' | 'updatedAt'>,
  ): Promise<Memory> {
    const now = Date.now();
    const text = doc.text.trim();
    const row = this.db
      .query<Row, (string | number | null)[]>(
        `INSERT INTO memories (id, chat_telegram_id, added_by_user_telegram_id,
           text, text_lower, source_message_telegram_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`,
      )
      .all(
        newId(),
        doc.chatTelegramId,
        doc.addedByUserTelegramId,
        text,
        text.toLowerCase(),
        doc.sourceMessageTelegramId ?? null,
        now,
        now,
      )[0]!;
    return toMemory(row);
  }

  async listByChat(chatTelegramId: number, limit = 50): Promise<Memory[]> {
    return this.db
      .query<Row, number[]>(
        `SELECT * FROM memories WHERE chat_telegram_id = ?
         ORDER BY created_at, id LIMIT ?`,
      )
      .all(chatTelegramId, limit)
      .map(toMemory);
  }

  async searchByChat(
    chatTelegramId: number,
    query: string | undefined,
    limit = 20,
  ): Promise<Memory[]> {
    return this.db
      .query<Row, (string | number)[]>(
        `SELECT * FROM memories
         WHERE chat_telegram_id = ? AND instr(text_lower, ?) > 0
         ORDER BY created_at DESC, id DESC LIMIT ?`,
      )
      .all(chatTelegramId, query?.trim().toLowerCase() ?? '', limit)
      .map(toMemory);
  }

  async deleteById(chatTelegramId: number, id: string): Promise<boolean> {
    const { changes } = this.db
      .query('DELETE FROM memories WHERE id = ? AND chat_telegram_id = ?')
      .run(id.toLowerCase(), chatTelegramId);
    return changes === 1;
  }
}
