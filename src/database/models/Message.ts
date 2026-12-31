import type { Database as Sqlite } from 'bun:sqlite';
import { TelegramUser, toTelegramUser } from './TelegramUser.js';
import { MessageType } from '../../common/message-types.js';
import { newId, toDate, toJson, toMs, type Row } from '../connection.js';

export interface MessageEdit {
  text?: string;
  editedAt: Date;
  version: number;
}

export interface MessageReaction {
  userTelegramId: number; // Reference to TelegramUser.telegramId
  emoji?: string;
  customEmojiId?: string;
  addedAt: Date;
}

export interface PopulatedMessageReaction {
  userTelegramId: number;
  user?: TelegramUser;
  emoji?: string;
  customEmojiId?: string;
  addedAt: Date;
}

export interface Message {
  _id?: string;
  telegramId: number;
  chatTelegramId: number;
  userTelegramId: number; // Reference to TelegramUser.telegramId
  text?: string;
  context?: string;
  fileName?: string;
  replyToMessageTelegramId?: number; // Reference to Message.telegramId
  replyQuoteText?: string;
  sentAt: Date;
  editDate?: Date;
  edits: MessageEdit[];
  reactions: MessageReaction[];
  messageType: MessageType;
  deliveryFormat?: string;
  deliveryText?: string;
  deliveryFallbackReason?: string;
  isDeleted?: boolean;
  deletedAt?: Date;
  forwardOrigin?: unknown;
  forwardFromUserTelegramId?: number; // Reference to TelegramUser.telegramId
  payload: unknown;
  createdAt: Date;
  updatedAt: Date;
}

export interface PopulatedMessage extends Omit<Message, 'reactions'> {
  user?: TelegramUser;
  replyToMessage?: {
    user?: TelegramUser;
  } & Message;
  reactions: PopulatedMessageReaction[];
  forwardFromUser?: TelegramUser;
}

export interface MessageStatsInput {
  chatTelegramId: number;
  since?: Date;
  until?: Date;
  timeZone: string;
  dayLimit: number;
  topUsersLimit: number;
  topHoursLimit: number;
  excludeUserTelegramId?: number;
}

export interface MessageDailyCount {
  day: string;
  count: number;
}

export interface MessageTopUserCount {
  userTelegramId: number;
  username?: string;
  firstName?: string;
  lastName?: string;
  isBot?: boolean;
  count: number;
}

export interface MessagePeakHourCount {
  hour: string;
  count: number;
}

export interface MessageStats {
  totalMessages: number;
  firstSentAt?: Date;
  lastSentAt?: Date;
  byDay: MessageDailyCount[];
  topUsers: MessageTopUserCount[];
  peakHours: MessagePeakHourCount[];
}

export interface RawMessageSnapshot {
  telegramId: number;
  sentAt?: Date;
  messageType?: MessageType;
  payload?: unknown;
}

type Param = string | number | null;

const toMessage = (row: Row): Message => ({
  _id: row.id as string,
  telegramId: row.telegram_id as number,
  chatTelegramId: row.chat_telegram_id as number,
  userTelegramId: row.user_telegram_id as number,
  text: (row.text as string | null) ?? undefined,
  context: (row.context as string | null) ?? undefined,
  fileName: (row.file_name as string | null) ?? undefined,
  replyToMessageTelegramId:
    (row.reply_to_message_telegram_id as number | null) ?? undefined,
  replyQuoteText: (row.reply_quote_text as string | null) ?? undefined,
  sentAt: toDate(row.sent_at)!,
  editDate: toDate(row.edit_date),
  edits: (JSON.parse(row.edits as string) as MessageEdit[]).map((edit) => ({
    ...edit,
    editedAt: new Date(edit.editedAt),
  })),
  reactions: (JSON.parse(row.reactions as string) as MessageReaction[]).map(
    (reaction) => ({ ...reaction, addedAt: new Date(reaction.addedAt) }),
  ),
  messageType: row.message_type as MessageType,
  deliveryFormat: (row.delivery_format as string | null) ?? undefined,
  deliveryText: (row.delivery_text as string | null) ?? undefined,
  deliveryFallbackReason:
    (row.delivery_fallback_reason as string | null) ?? undefined,
  isDeleted: row.is_deleted === null ? undefined : row.is_deleted === 1,
  deletedAt: toDate(row.deleted_at),
  forwardOrigin: row.forward_origin
    ? JSON.parse(row.forward_origin as string)
    : undefined,
  forwardFromUserTelegramId:
    (row.forward_from_user_telegram_id as number | null) ?? undefined,
  payload: row.payload ? JSON.parse(row.payload as string) : undefined,
  createdAt: toDate(row.created_at)!,
  updatedAt: toDate(row.updated_at)!,
});

const formatterFor = (timeZone: string) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  });

const QUARTER_HOUR_MS = 15 * 60 * 1000;

export class MessageModel {
  constructor(private db: Sqlite) {}

  private select(
    where: string,
    params: Param[],
    tail = '',
  ): PopulatedMessage[] {
    return this.populate(
      this.db
        .query<Row, Param[]>(`SELECT * FROM messages WHERE ${where} ${tail}`)
        .all(...params)
        .map(toMessage),
    );
  }

  private populate(messages: Message[]): PopulatedMessage[] {
    const users = new Map<number, TelegramUser | undefined>();
    const findUser = (telegramId?: number): TelegramUser | undefined => {
      if (telegramId === undefined) return undefined;
      if (!users.has(telegramId)) {
        const row = this.db
          .query<
            Row,
            [number]
          >('SELECT * FROM telegram_users WHERE telegram_id = ?')
          .get(telegramId);
        users.set(telegramId, row ? toTelegramUser(row) : undefined);
      }
      return users.get(telegramId);
    };
    const findReply = (message: Message) => {
      if (message.replyToMessageTelegramId === undefined) return undefined;
      const row = this.findRow(
        message.replyToMessageTelegramId,
        message.chatTelegramId,
      );
      if (!row) return undefined;
      const reply = toMessage(row);
      return { ...reply, user: findUser(reply.userTelegramId) };
    };

    return messages.map((message) => ({
      ...message,
      user: findUser(message.userTelegramId),
      replyToMessage: findReply(message),
      forwardFromUser: findUser(message.forwardFromUserTelegramId),
      reactions: message.reactions.map((reaction) => ({
        ...reaction,
        user: findUser(reaction.userTelegramId),
      })),
    }));
  }

  private findRow(telegramId: number, chatTelegramId: number): Row | null {
    return this.db
      .query<
        Row,
        number[]
      >('SELECT * FROM messages WHERE chat_telegram_id = ? AND telegram_id = ?')
      .get(chatTelegramId, telegramId);
  }

  async findByMessageTelegramId(
    telegramId: number,
    chatTelegramId: number,
  ): Promise<PopulatedMessage | null> {
    const row = this.findRow(telegramId, chatTelegramId);
    return row ? this.populate([toMessage(row)])[0]! : null;
  }

  async findByDbId(id: string): Promise<PopulatedMessage | null> {
    return this.select('id = ?', [id.toLowerCase()])[0] ?? null;
  }

  async findRawByMessageTelegramId(
    telegramId: number,
    chatTelegramId: number,
  ): Promise<RawMessageSnapshot | null> {
    const row = this.findRow(telegramId, chatTelegramId);
    if (!row) return null;
    const { sentAt, messageType, payload } = toMessage(row);
    return { telegramId, sentAt, messageType, payload };
  }

  async saveMessage(messageData: Partial<Message>): Promise<Message> {
    const now = Date.now();
    const text = messageData.text ?? null;
    const row = this.db
      .query<Row, Param[]>(
        `INSERT INTO messages (id, telegram_id, chat_telegram_id,
           user_telegram_id, text, text_lower, context, file_name,
           reply_to_message_telegram_id, reply_quote_text, sent_at, edit_date,
           message_type, delivery_format, delivery_text,
           delivery_fallback_reason, is_deleted, deleted_at, forward_origin,
           forward_from_user_telegram_id, payload, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (chat_telegram_id, telegram_id) DO UPDATE SET
           user_telegram_id = excluded.user_telegram_id,
           text = excluded.text,
           text_lower = excluded.text_lower,
           context = excluded.context,
           file_name = excluded.file_name,
           reply_to_message_telegram_id = excluded.reply_to_message_telegram_id,
           reply_quote_text = excluded.reply_quote_text,
           sent_at = excluded.sent_at,
           edit_date = excluded.edit_date,
           message_type = excluded.message_type,
           delivery_format = excluded.delivery_format,
           delivery_text = excluded.delivery_text,
           delivery_fallback_reason = excluded.delivery_fallback_reason,
           is_deleted = excluded.is_deleted,
           deleted_at = excluded.deleted_at,
           forward_origin = excluded.forward_origin,
           forward_from_user_telegram_id = excluded.forward_from_user_telegram_id,
           payload = excluded.payload,
           updated_at = excluded.updated_at
         RETURNING *`,
      )
      .all(
        newId(),
        messageData.telegramId!,
        messageData.chatTelegramId!,
        messageData.userTelegramId!,
        text,
        text?.toLowerCase() ?? null,
        messageData.context ?? null,
        messageData.fileName ?? null,
        messageData.replyToMessageTelegramId ?? null,
        messageData.replyQuoteText ?? null,
        toMs(messageData.sentAt) ?? now,
        toMs(messageData.editDate),
        messageData.messageType || 'text',
        messageData.deliveryFormat ?? null,
        messageData.deliveryText ?? null,
        messageData.deliveryFallbackReason ?? null,
        messageData.isDeleted === undefined
          ? null
          : Number(messageData.isDeleted),
        toMs(messageData.deletedAt),
        toJson(messageData.forwardOrigin),
        messageData.forwardFromUserTelegramId ?? null,
        toJson(messageData.payload),
        now,
        now,
      )[0]!;
    return toMessage(row);
  }

  private update(
    telegramId: number,
    chatTelegramId: number,
    set: string,
    params: Param[],
  ): number {
    return this.db
      .query(
        `UPDATE messages SET ${set}, updated_at = ?
         WHERE chat_telegram_id = ? AND telegram_id = ?`,
      )
      .run(...params, Date.now(), chatTelegramId, telegramId).changes;
  }

  async updateMessageContext(
    messageTelegramId: number,
    chatTelegramId: number,
    context: string,
  ): Promise<void> {
    this.update(messageTelegramId, chatTelegramId, 'context = ?', [context]);
  }

  private requireMessage(telegramId: number, chatTelegramId: number): Message {
    const row = this.findRow(telegramId, chatTelegramId);
    if (!row) throw new Error('Message not found');
    return toMessage(row);
  }

  async editMessage(
    messageId: number,
    chatId: number,
    newText: string,
  ): Promise<void> {
    const { text, edits } = this.requireMessage(messageId, chatId);
    const now = new Date();
    const editEntry: MessageEdit = {
      text,
      editedAt: now,
      version: edits.length + 1,
    };
    this.update(
      messageId,
      chatId,
      'text = ?, text_lower = ?, edit_date = ?, edits = ?',
      [
        newText,
        newText.toLowerCase(),
        now.getTime(),
        JSON.stringify([...edits, editEntry]),
      ],
    );
  }

  private saveReactions(
    telegramId: number,
    chatTelegramId: number,
    kept: MessageReaction[],
    added: Omit<MessageReaction, 'userTelegramId' | 'addedAt'>[],
    userTelegramId: number,
  ): void {
    const addedAt = new Date();
    this.update(telegramId, chatTelegramId, 'reactions = ?', [
      JSON.stringify([
        ...kept,
        ...added.map((reaction) => ({ ...reaction, userTelegramId, addedAt })),
      ]),
    ]);
  }

  async updateReactions(
    messageTelegramId: number,
    chatTelegramId: number,
    userTelegramId: number,
    addedReactions: Omit<MessageReaction, 'userTelegramId' | 'addedAt'>[],
    removedReactions: Omit<MessageReaction, 'userTelegramId' | 'addedAt'>[],
  ): Promise<void> {
    const { reactions } = this.requireMessage(
      messageTelegramId,
      chatTelegramId,
    );
    const kept = reactions.filter(
      (reaction) =>
        reaction.userTelegramId !== userTelegramId ||
        !removedReactions.some(
          (r) =>
            r.emoji === reaction.emoji &&
            r.customEmojiId === reaction.customEmojiId,
        ),
    );
    this.saveReactions(
      messageTelegramId,
      chatTelegramId,
      kept,
      addedReactions,
      userTelegramId,
    );
  }

  async replaceUserReactions(
    messageTelegramId: number,
    chatTelegramId: number,
    userTelegramId: number,
    reactions: Omit<MessageReaction, 'userTelegramId' | 'addedAt'>[],
  ): Promise<void> {
    const message = this.requireMessage(messageTelegramId, chatTelegramId);
    this.saveReactions(
      messageTelegramId,
      chatTelegramId,
      message.reactions.filter((r) => r.userTelegramId !== userTelegramId),
      reactions,
      userTelegramId,
    );
  }

  async markDeleted(
    messageTelegramId: number,
    chatTelegramId: number,
  ): Promise<void> {
    this.update(
      messageTelegramId,
      chatTelegramId,
      'is_deleted = 1, deleted_at = ?',
      [Date.now()],
    );
  }

  async getRecentMessages(
    chatId: number,
    limit: number,
  ): Promise<PopulatedMessage[]> {
    return this.select(
      'chat_telegram_id = ?',
      [chatId, limit],
      'ORDER BY sent_at DESC, telegram_id DESC LIMIT ?',
    );
  }

  async getMessagesBefore(
    chatId: number,
    messageTelegramId: number,
    limit: number,
  ): Promise<PopulatedMessage[]> {
    return this.searchMessages({
      chatTelegramId: chatId,
      beforeMessageTelegramId: messageTelegramId,
      limit,
    });
  }

  async searchMessages(input: {
    chatTelegramId: number;
    query?: string;
    since?: Date;
    until?: Date;
    fromUserTelegramId?: number;
    beforeMessageTelegramId?: number;
    limit: number;
  }): Promise<PopulatedMessage[]> {
    const where = ['chat_telegram_id = ?'];
    const params: Param[] = [input.chatTelegramId];
    const add = (condition: string, value: Param) => {
      where.push(condition);
      params.push(value);
    };

    const query = input.query?.trim().toLowerCase();
    if (query) add('instr(text_lower, ?) > 0', query);
    if (input.since) add('sent_at >= ?', input.since.getTime());
    if (input.until) add('sent_at <= ?', input.until.getTime());
    if (typeof input.fromUserTelegramId === 'number') {
      add('user_telegram_id = ?', input.fromUserTelegramId);
    }
    if (typeof input.beforeMessageTelegramId === 'number') {
      add('telegram_id < ?', input.beforeMessageTelegramId);
    }

    return this.select(
      where.join(' AND '),
      [...params, input.limit],
      'ORDER BY telegram_id DESC LIMIT ?',
    );
  }

  async getChatStats(input: MessageStatsInput): Promise<MessageStats> {
    const where = `chat_telegram_id = ? AND sent_at >= ? AND sent_at < ?
      AND user_telegram_id IS NOT ?`;
    const params: Param[] = [
      input.chatTelegramId,
      input.since?.getTime() ?? 0,
      input.until?.getTime() ?? Number.MAX_SAFE_INTEGER,
      input.excludeUserTelegramId ?? null,
    ];

    const totals = this.db
      .query<Row, Param[]>(
        `SELECT count(*) AS n, min(sent_at) AS first, max(sent_at) AS last
         FROM messages WHERE ${where}`,
      )
      .get(...params)!;

    const topUsers = this.db
      .query<Row, Param[]>(
        `SELECT m.user_telegram_id, m.n, u.username, u.first_name, u.last_name,
           u.is_bot
         FROM (SELECT user_telegram_id, count(*) AS n FROM messages
               WHERE ${where} GROUP BY user_telegram_id
               ORDER BY n DESC, user_telegram_id LIMIT ?) m
         LEFT JOIN telegram_users u ON u.telegram_id = m.user_telegram_id
         ORDER BY m.n DESC, m.user_telegram_id`,
      )
      .all(...params, input.topUsersLimit);

    const byDay = new Map<string, number>();
    const byHour = new Map<string, number>();
    const formatter = formatterFor(input.timeZone);
    const buckets = this.db
      .query<{ bucket: number; n: number }, Param[]>(
        `SELECT sent_at / ${QUARTER_HOUR_MS} AS bucket, count(*) AS n
         FROM messages WHERE ${where} GROUP BY bucket`,
      )
      .all(...params);
    for (const { bucket, n } of buckets) {
      const parts = Object.fromEntries(
        formatter
          .formatToParts(bucket * QUARTER_HOUR_MS)
          .map(({ type, value }) => [type, value]),
      );
      const day = `${parts.year}-${parts.month}-${parts.day}`;
      const hour = `${day} ${parts.hour}:00`;
      byDay.set(day, (byDay.get(day) ?? 0) + n);
      byHour.set(hour, (byHour.get(hour) ?? 0) + n);
    }

    return {
      totalMessages: totals.n as number,
      firstSentAt: toDate(totals.first),
      lastSentAt: toDate(totals.last),
      byDay: [...byDay]
        .map(([day, count]) => ({ day, count }))
        .sort((a, b) => (a.day < b.day ? 1 : -1))
        .slice(0, input.dayLimit),
      topUsers: topUsers.map((row) => ({
        userTelegramId: row.user_telegram_id as number,
        username: (row.username as string | null) ?? undefined,
        firstName: (row.first_name as string | null) ?? undefined,
        lastName: (row.last_name as string | null) ?? undefined,
        isBot: row.is_bot === null ? undefined : row.is_bot === 1,
        count: row.n as number,
      })),
      peakHours: [...byHour]
        .map(([hour, count]) => ({ hour, count }))
        .sort((a, b) => b.count - a.count || (a.hour < b.hour ? 1 : -1))
        .slice(0, input.topHoursLimit),
    };
  }

  async getMessagesAscending(
    chatId: number,
    skip: number,
    limit: number,
  ): Promise<PopulatedMessage[]> {
    return this.select(
      'chat_telegram_id = ?',
      [chatId, limit, skip],
      'ORDER BY sent_at, telegram_id LIMIT ? OFFSET ?',
    );
  }

  async countMessages(chatId: number): Promise<number> {
    return this.db
      .query<
        { n: number },
        [number]
      >('SELECT count(*) AS n FROM messages WHERE chat_telegram_id = ?')
      .get(chatId)!.n;
  }

  async countAllMessages(): Promise<number> {
    return this.db
      .query<{ n: number }, []>('SELECT count(*) AS n FROM messages')
      .get()!.n;
  }

  async getMessageCountsByChat(): Promise<
    { chatTelegramId: number; count: number }[]
  > {
    return this.db
      .query<{ chatTelegramId: number; count: number }, []>(
        `SELECT chat_telegram_id AS chatTelegramId, count(*) AS count
         FROM messages GROUP BY chat_telegram_id ORDER BY count DESC`,
      )
      .all();
  }
}
