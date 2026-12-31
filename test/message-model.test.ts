import assert from 'node:assert/strict';
import test from 'node:test';
import { openDatabase } from '../src/database/connection.js';
import { MemoryModel } from '../src/database/models/Memory.js';
import { MessageModel, type Message } from '../src/database/models/Message.js';
import { SummaryModel } from '../src/database/models/Summary.js';
import { TelegramUserModel } from '../src/database/models/TelegramUser.js';
import { sqliteSessions } from '../src/database/session-storage.js';

const CHAT = -100123;

const setup = () => {
  const db = openDatabase(':memory:');
  const messages = new MessageModel(db);
  const save = (telegramId: number, overrides: Partial<Message> = {}) =>
    messages.saveMessage({
      telegramId,
      chatTelegramId: CHAT,
      userTelegramId: 42,
      text: `message ${telegramId}`,
      sentAt: new Date(Date.UTC(2026, 0, 1, 0, telegramId)),
      messageType: 'text',
      payload: { message_id: telegramId },
      ...overrides,
    });
  return { db, messages, users: new TelegramUserModel(db), save };
};

const ids = (found: { telegramId: number }[]) => found.map((m) => m.telegramId);

test('saveMessage upserts by telegram id within chat and keeps edits and reactions', async () => {
  const { messages, save } = setup();
  const first = await save(1, { text: 'before' });
  await save(1, { chatTelegramId: -5, text: 'other chat' });
  await messages.editMessage(1, CHAT, 'edited');
  await messages.updateReactions(1, CHAT, 7, [{ emoji: '🔥' }], []);
  const again = await save(1, { text: 'after' });

  assert.equal(again._id, first._id);
  assert.equal(again.text, 'after');
  assert.equal(again.edits[0]?.text, 'before');
  assert.equal(again.reactions[0]?.emoji, '🔥');
  assert.equal(await messages.countAllMessages(), 2);
  assert.equal(await messages.countMessages(CHAT), 1);
});

test('messages are populated with author, reply, forward and reaction users', async () => {
  const { messages, users, save } = setup();
  await users.upsertUser({ telegramId: 42, username: 'author' });
  await users.upsertUser({ telegramId: 43, username: 'other', isBot: true });
  await save(1, { userTelegramId: 43 });
  await save(2, {
    replyToMessageTelegramId: 1,
    forwardFromUserTelegramId: 43,
    forwardOrigin: { type: 'user' },
  });
  await messages.updateReactions(2, CHAT, 43, [{ emoji: '👍' }], []);

  const message = (await messages.findByMessageTelegramId(2, CHAT))!;
  assert.equal(message.user?.username, 'author');
  assert.equal(message.replyToMessage?.telegramId, 1);
  assert.equal(message.replyToMessage?.user?.username, 'other');
  assert.equal(message.forwardFromUser?.isBot, true);
  assert.equal(message.reactions[0]?.user?.username, 'other');
  assert.ok(message.reactions[0]?.addedAt instanceof Date);
  assert.deepEqual(message.forwardOrigin, { type: 'user' });
  assert.equal((await messages.findByDbId(message._id!))?.telegramId, 2);
  assert.equal(await messages.findByDbId('nope'), null);
});

test('reactions are added, removed and replaced per user', async () => {
  const { messages, save } = setup();
  await save(1);
  await messages.updateReactions(
    1,
    CHAT,
    7,
    [{ emoji: '🔥' }, { emoji: '👍' }],
    [],
  );
  await messages.updateReactions(1, CHAT, 8, [{ emoji: '🔥' }], []);
  await messages.updateReactions(1, CHAT, 7, [], [{ emoji: '🔥' }]);
  const emojis = async () =>
    (await messages.findByMessageTelegramId(1, CHAT))!.reactions.map(
      (r) => `${r.userTelegramId}${r.emoji}`,
    );
  assert.deepEqual(await emojis(), ['7👍', '8🔥']);
  await messages.replaceUserReactions(1, CHAT, 7, [{ emoji: '💩' }]);
  assert.deepEqual(await emojis(), ['8🔥', '7💩']);
  await assert.rejects(
    messages.updateReactions(99, CHAT, 7, [], []),
    /Message not found/,
  );
});

test('searchMessages is case-insensitive for Cyrillic and treats metacharacters literally', async () => {
  const { messages, save } = setup();
  await save(1, { text: 'ПРИВЕТ, Їжак' });
  await save(2, { text: 'a+b?(test) 100%' });
  await save(3, { text: undefined });
  const search = async (query: string) =>
    ids(
      await messages.searchMessages({ chatTelegramId: CHAT, query, limit: 5 }),
    );

  assert.deepEqual(await search('привет'), [1]);
  assert.deepEqual(await search('їЖАК'), [1]);
  assert.deepEqual(await search('A+B?(test)'), [2]);
  assert.deepEqual(await search('100%'), [2]);
  assert.deepEqual(await search('a.b'), []);
  await messages.editMessage(1, CHAT, 'Пока');
  assert.deepEqual(await search('привет'), []);
  assert.deepEqual(await search('ПОКА'), [1]);
});

test('messages are filtered, ordered and paginated', async () => {
  const { messages, save } = setup();
  for (let i = 1; i <= 6; i++) await save(i, { userTelegramId: i % 2 ? 1 : 2 });

  assert.deepEqual(ids(await messages.getRecentMessages(CHAT, 2)), [6, 5]);
  assert.deepEqual(ids(await messages.getMessagesBefore(CHAT, 4, 2)), [3, 2]);
  assert.deepEqual(
    ids(await messages.getMessagesAscending(CHAT, 1, 2)),
    [2, 3],
  );
  const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 0, minute));
  assert.deepEqual(
    ids(
      await messages.searchMessages({
        chatTelegramId: CHAT,
        since: at(2),
        until: at(5),
        fromUserTelegramId: 1,
        limit: 10,
      }),
    ),
    [5, 3],
  );
});

test('markDeleted and context updates persist, raw lookup returns the payload', async () => {
  const { messages, save } = setup();
  await save(1);
  await messages.markDeleted(1, CHAT);
  await messages.updateMessageContext(1, CHAT, 'a photo');
  const message = (await messages.findByMessageTelegramId(1, CHAT))!;
  assert.equal(message.isDeleted, true);
  assert.equal(message.context, 'a photo');
  assert.deepEqual(await messages.findRawByMessageTelegramId(1, CHAT), {
    telegramId: 1,
    sentAt: new Date(Date.UTC(2026, 0, 1, 0, 1)),
    messageType: 'text',
    payload: { message_id: 1 },
  });
});

test('getChatStats groups by local day and hour, excludes a user and honours an exclusive until', async () => {
  const { messages, users, save } = setup();
  await users.upsertUser({
    telegramId: 1,
    username: 'stasik',
    firstName: 'Стасік',
  });
  const at = (iso: string, userTelegramId = 1) => ({
    sentAt: new Date(iso),
    userTelegramId,
  });
  await save(1, at('2026-06-24T21:30:00Z'));
  await save(2, at('2026-06-25T10:00:00Z'));
  await save(3, at('2026-06-25T10:59:59Z', 2));
  await save(4, at('2026-06-25T10:30:00Z', 999));
  await save(5, at('2026-06-25T21:00:00Z'));

  const stats = await messages.getChatStats({
    chatTelegramId: CHAT,
    since: new Date('2026-06-24T21:00:00Z'),
    until: new Date('2026-06-25T21:00:00Z'),
    timeZone: 'Europe/Kiev',
    dayLimit: 7,
    topUsersLimit: 1,
    topHoursLimit: 1,
    excludeUserTelegramId: 999,
  });

  assert.deepEqual(stats, {
    totalMessages: 3,
    firstSentAt: new Date('2026-06-24T21:30:00Z'),
    lastSentAt: new Date('2026-06-25T10:59:59Z'),
    byDay: [{ day: '2026-06-25', count: 3 }],
    topUsers: [
      {
        userTelegramId: 1,
        username: 'stasik',
        firstName: 'Стасік',
        lastName: undefined,
        isBot: false,
        count: 2,
      },
    ],
    peakHours: [{ hour: '2026-06-25 13:00', count: 2 }],
  });

  const kathmandu = await messages.getChatStats({
    chatTelegramId: CHAT,
    timeZone: 'Asia/Kathmandu',
    dayLimit: 7,
    topUsersLimit: 5,
    topHoursLimit: 10,
  });
  assert.equal(kathmandu.totalMessages, 5);
  assert.deepEqual(kathmandu.peakHours[0], {
    hour: '2026-06-25 16:00',
    count: 2,
  });
});

test('user history records the previous identity only on change', async () => {
  const { users } = setup();
  await users.upsertUser({ telegramId: 1, username: 'old' });
  await users.upsertUser({ telegramId: 1, username: 'old' });
  const user = await users.upsertUser({ telegramId: 1, username: 'new' });
  assert.equal(user.username, 'new');
  assert.equal(user.history.length, 1);
  assert.equal(user.history[0]?.username, 'old');
  assert.ok(user.history[0]?.timestamp instanceof Date);
});

test('memories, summaries and sessions round-trip', async () => {
  const { db } = setup();
  const memories = new MemoryModel(db);
  const memory = await memories.addMemory({
    chatTelegramId: CHAT,
    addedByUserTelegramId: 1,
    text: '  Любит Чай ',
  });
  assert.equal(memory.text, 'Любит Чай');
  assert.equal((await memories.searchByChat(CHAT, 'чай')).length, 1);
  assert.equal((await memories.searchByChat(CHAT, undefined)).length, 1);
  assert.equal(await memories.deleteById(-1, memory._id!), false);
  assert.equal(await memories.deleteById(CHAT, memory._id!), true);

  const summaries = new SummaryModel(db);
  for (const summary of ['a', 'b']) {
    await summaries.upsertSummary({
      chatTelegramId: CHAT,
      level: 0,
      index: 0,
      summary,
    });
  }
  await summaries.upsertSummary({
    chatTelegramId: CHAT,
    level: 0,
    index: 1,
    summary: 'c',
  });
  assert.deepEqual(
    (await summaries.getByLevelAscending(CHAT, 0)).map((s) => s.summary),
    ['b', 'c'],
  );
  assert.equal(
    (await summaries.getRangeByLevelAscending(CHAT, 0, 1, 5))[0]?.summary,
    'c',
  );

  const sessions = sqliteSessions<{ n: number }>(db);
  await sessions.write('1', { n: 1 });
  await sessions.write('1', { n: 2 });
  assert.deepEqual(await sessions.read('1'), { n: 2 });
  await sessions.delete('1');
  assert.equal(await sessions.read('1'), undefined);
});
