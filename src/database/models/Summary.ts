import type { Database as Sqlite } from 'bun:sqlite';
import { newId, toDate, toMs, type Row } from '../connection.js';

export interface Summary {
  _id?: string;
  chatTelegramId: number;
  level: number; // 0 = 200 messages, 1 = 200 summaries of level 0, etc.
  index: number; // sequence index at this level
  summary: string;
  startSentAt?: Date;
  endSentAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const toSummary = (row: Row): Summary => ({
  _id: row.id as string,
  chatTelegramId: row.chat_telegram_id as number,
  level: row.level as number,
  index: row.idx as number,
  summary: row.summary as string,
  startSentAt: toDate(row.start_sent_at),
  endSentAt: toDate(row.end_sent_at),
  createdAt: toDate(row.created_at)!,
  updatedAt: toDate(row.updated_at)!,
});

export class SummaryModel {
  constructor(private db: Sqlite) {}

  async getCount(chatTelegramId: number, level: number): Promise<number> {
    return this.db
      .query<{ n: number }, number[]>(
        `SELECT count(*) AS n FROM summaries
         WHERE chat_telegram_id = ? AND level = ?`,
      )
      .get(chatTelegramId, level)!.n;
  }

  async exists(
    chatTelegramId: number,
    level: number,
    index: number,
  ): Promise<boolean> {
    return !!this.db
      .query(
        `SELECT 1 FROM summaries
         WHERE chat_telegram_id = ? AND level = ? AND idx = ?`,
      )
      .get(chatTelegramId, level, index);
  }

  async getByLevelAscending(
    chatTelegramId: number,
    level: number,
  ): Promise<Summary[]> {
    return this.getRangeByLevelAscending(chatTelegramId, level, 0, -1);
  }

  async getRangeByLevelAscending(
    chatTelegramId: number,
    level: number,
    skip: number,
    limit: number,
  ): Promise<Summary[]> {
    return this.db
      .query<Row, number[]>(
        `SELECT * FROM summaries WHERE chat_telegram_id = ? AND level = ?
         ORDER BY idx LIMIT ? OFFSET ?`,
      )
      .all(chatTelegramId, level, limit, skip)
      .map(toSummary);
  }

  async upsertSummary(
    doc: Omit<Summary, '_id' | 'createdAt' | 'updatedAt'>,
  ): Promise<void> {
    const now = Date.now();
    this.db
      .query(
        `INSERT INTO summaries (id, chat_telegram_id, level, idx, summary,
           start_sent_at, end_sent_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (chat_telegram_id, level, idx) DO UPDATE SET
           summary = excluded.summary,
           start_sent_at = excluded.start_sent_at,
           end_sent_at = excluded.end_sent_at,
           updated_at = excluded.updated_at`,
      )
      .run(
        newId(),
        doc.chatTelegramId,
        doc.level,
        doc.index,
        doc.summary,
        toMs(doc.startSentAt),
        toMs(doc.endSentAt),
        now,
        now,
      );
  }
}
