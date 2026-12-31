import assert from 'node:assert/strict';
import test from 'node:test';
import { ObjectId, type Db } from 'mongodb';
import { openDatabase } from '../src/database/connection.js';
import { importCollections } from '../src/database/import-mongo.js';

const source = (data: Record<string, object[]>) =>
  ({
    collection: (name: string) => ({
      find: () => data[name] ?? [],
      countDocuments: async () => data[name]?.length ?? 0,
    }),
  }) as unknown as Pick<Db, 'collection'>;

const sentAt = new Date('2026-01-02T03:04:05Z');
const message = (telegramId: number, extra: object = {}) => ({
  _id: new ObjectId(),
  telegramId,
  chatTelegramId: -1001234567890,
  userTelegramId: 7,
  sentAt,
  ...extra,
});
const user = { _id: new ObjectId(), telegramId: 7, username: null };

const read = (db: ReturnType<typeof openDatabase>, sql: string) =>
  db.query(sql).get() as Record<string, unknown>;

test('imports documents with missing and null optional fields', async () => {
  const db = openDatabase(':memory:');
  await importCollections(
    db,
    source({
      telegramusers: [user],
      messages: [
        message(1, { text: null, replyToMessageTelegramId: null }),
        message(2, {
          text: 'ПРИВІТ',
          reactions: [
            { userTelegramId: 7, emoji: '👍', addedAt: sentAt, user },
          ],
        }),
      ],
    }),
  );

  const row = read(db, 'SELECT * FROM messages WHERE telegram_id = 2');
  assert.equal(row.text_lower, 'привіт');
  assert.equal(row.sent_at, sentAt.getTime());
  assert.equal(JSON.parse(String(row.reactions))[0].user, undefined);
  assert.equal(read(db, 'PRAGMA user_version').user_version, 1);
});

test('a bad document names itself and leaves nothing behind', async () => {
  const db = openDatabase(':memory:');
  const bad = message(2, { sentAt: null });

  await assert.rejects(
    importCollections(
      db,
      source({ telegramusers: [user], messages: [message(1), bad] }),
    ),
    new RegExp(`Cannot import messages document ${bad._id}`),
  );
  assert.equal(read(db, 'SELECT count(*) AS n FROM telegram_users').n, 0);
  assert.equal(read(db, 'SELECT count(*) AS n FROM messages').n, 0);
  assert.equal(read(db, 'PRAGMA user_version').user_version, 0);
});
