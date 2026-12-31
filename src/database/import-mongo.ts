import type { Database as Sqlite } from 'bun:sqlite';
import { MongoClient, type Db, type Document } from 'mongodb';
import logger from '../common/logger.js';
import { toJson, toMs } from './connection.js';

type Value = string | number | null;

const lower = (text?: string | null) => text?.toLowerCase() ?? null;
const flag = (value: unknown) => (value == null ? null : Number(value));

const TABLES: Record<
  string,
  { table: string; toRow: (doc: Document) => Record<string, Value> }
> = {
  telegramusers: {
    table: 'telegram_users',
    toRow: (d) => ({
      id: String(d._id),
      telegram_id: d.telegramId,
      username: d.username ?? null,
      first_name: d.firstName ?? null,
      last_name: d.lastName ?? null,
      is_bot: d.isBot ? 1 : 0,
      is_premium: flag(d.isPremium),
      language_code: d.languageCode ?? null,
      history: JSON.stringify(d.history ?? []),
      created_at: toMs(d.createdAt ?? d._id.getTimestamp()),
      updated_at: toMs(d.updatedAt ?? d._id.getTimestamp()),
    }),
  },
  messages: {
    table: 'messages',
    toRow: (d) => ({
      id: String(d._id),
      telegram_id: d.telegramId,
      chat_telegram_id: d.chatTelegramId,
      user_telegram_id: d.userTelegramId,
      text: d.text ?? null,
      text_lower: lower(d.text),
      context: d.context ?? null,
      file_name: d.fileName ?? null,
      reply_to_message_telegram_id: d.replyToMessageTelegramId ?? null,
      reply_quote_text: d.replyQuoteText ?? null,
      sent_at: toMs(d.sentAt),
      edit_date: toMs(d.editDate),
      edits: JSON.stringify(d.edits ?? []),
      reactions: JSON.stringify(
        (d.reactions ?? []).map((r: Document) => ({
          userTelegramId: r.userTelegramId,
          emoji: r.emoji ?? undefined,
          customEmojiId: r.customEmojiId ?? undefined,
          addedAt: r.addedAt,
        })),
      ),
      message_type: d.messageType ?? 'text',
      delivery_format: d.deliveryFormat ?? null,
      delivery_text: d.deliveryText ?? null,
      delivery_fallback_reason: d.deliveryFallbackReason ?? null,
      is_deleted: flag(d.isDeleted),
      deleted_at: toMs(d.deletedAt),
      forward_origin: toJson(d.forwardOrigin),
      forward_from_user_telegram_id: d.forwardFromUserTelegramId ?? null,
      payload: toJson(d.payload),
      created_at: toMs(d.createdAt ?? d.sentAt),
      updated_at: toMs(d.updatedAt ?? d.sentAt),
    }),
  },
  summaries: {
    table: 'summaries',
    toRow: (d) => ({
      id: String(d._id),
      chat_telegram_id: d.chatTelegramId,
      level: d.level,
      idx: d.index,
      summary: d.summary,
      start_sent_at: toMs(d.startSentAt),
      end_sent_at: toMs(d.endSentAt),
      created_at: toMs(d.createdAt),
      updated_at: toMs(d.updatedAt),
    }),
  },
  memories: {
    table: 'memories',
    toRow: (d) => ({
      id: String(d._id),
      chat_telegram_id: d.chatTelegramId,
      added_by_user_telegram_id: d.addedByUserTelegramId,
      text: d.text,
      text_lower: lower(d.text),
      source_message_telegram_id: d.sourceMessageTelegramId ?? null,
      created_at: toMs(d.createdAt),
      updated_at: toMs(d.updatedAt),
    }),
  },
  codexauth: {
    table: 'codex_auth',
    toRow: (d) => ({
      id: String(d._id),
      data: JSON.stringify(d.data),
      updated_at: toMs(d.updatedAt),
    }),
  },
  sessions: {
    table: 'sessions',
    toRow: (d) => ({ key: d.key, value: JSON.stringify(d.value) }),
  },
};

export const importMongo = async (db: Sqlite, uri: string): Promise<void> => {
  const client = new MongoClient(uri);
  try {
    await client.connect();
    await importCollections(db, client.db());
  } finally {
    await client.close();
  }
};

export const importCollections = async (
  db: Sqlite,
  source: Pick<Db, 'collection'>,
): Promise<void> => {
  const counts: Record<string, number> = {};

  db.run('BEGIN IMMEDIATE');
  try {
    for (const [name, { table, toRow }] of Object.entries(TABLES)) {
      let read = 0;
      for await (const doc of source.collection(name).find()) {
        try {
          const row = toRow(doc);
          const columns = Object.keys(row);
          db.query(
            `INSERT INTO ${table} (${columns.join(', ')})
             VALUES (${columns.map(() => '?').join(', ')})`,
          ).run(...Object.values(row));
        } catch (error) {
          throw new Error(`Cannot import ${name} document ${doc._id}`, {
            cause: error,
          });
        }
        read += 1;
      }
      const expected = await source.collection(name).countDocuments();
      if (read !== expected) {
        throw new Error(`Imported ${read} of ${expected} ${name} documents`);
      }
      counts[name] = read;
    }

    if (!counts.messages) {
      throw new Error('MONGODB_URI points at a database without messages');
    }

    db.run('PRAGMA user_version = 1');
    db.run('COMMIT');
    logger.info(counts, 'Imported data from MongoDB');
  } catch (error) {
    if (db.inTransaction) db.run('ROLLBACK');
    throw error;
  }
};
