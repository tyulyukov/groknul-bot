import type { Database as Sqlite } from 'bun:sqlite';
import { newId, toDate, type Row } from '../connection.js';

export interface TelegramUserHistory {
  username?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  languageCode?: string | null;
  isPremium?: boolean | null;
  timestamp: Date;
}

export interface TelegramUser {
  _id?: string;
  telegramId: number;
  username?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  isBot: boolean;
  isPremium?: boolean;
  languageCode?: string | null;
  history: TelegramUserHistory[];
  createdAt: Date;
  updatedAt: Date;
}

export const toTelegramUser = (row: Row): TelegramUser => ({
  _id: row.id as string,
  telegramId: row.telegram_id as number,
  username: row.username as string | null,
  firstName: row.first_name as string | null,
  lastName: row.last_name as string | null,
  isBot: row.is_bot === 1,
  isPremium: row.is_premium === 1,
  languageCode: row.language_code as string | null,
  history: (JSON.parse(row.history as string) as TelegramUserHistory[]).map(
    (entry) => ({ ...entry, timestamp: new Date(entry.timestamp) }),
  ),
  createdAt: toDate(row.created_at)!,
  updatedAt: toDate(row.updated_at)!,
});

export class TelegramUserModel {
  constructor(private db: Sqlite) {}

  async findByTelegramId(telegramId: number): Promise<TelegramUser | null> {
    const row = this.db
      .query<
        Row,
        [number]
      >('SELECT * FROM telegram_users WHERE telegram_id = ?')
      .get(telegramId);
    return row ? toTelegramUser(row) : null;
  }

  async upsertUser(userData: Partial<TelegramUser>): Promise<TelegramUser> {
    const existingUser = await this.findByTelegramId(userData.telegramId!);
    const now = new Date();

    if (existingUser) {
      const normalizeString = (value?: string | null): string =>
        (value ?? '').trim();
      const normalizeBoolean = (value?: boolean | null): boolean =>
        value === true;

      const hasChanged =
        normalizeString(existingUser.username) !==
          normalizeString(userData.username) ||
        normalizeString(existingUser.firstName) !==
          normalizeString(userData.firstName) ||
        normalizeString(existingUser.lastName) !==
          normalizeString(userData.lastName) ||
        normalizeString(existingUser.languageCode) !==
          normalizeString(userData.languageCode) ||
        normalizeBoolean(existingUser.isPremium) !==
          normalizeBoolean(userData.isPremium);

      if (hasChanged) {
        const historyEntry: TelegramUserHistory = {
          username: existingUser.username,
          firstName: existingUser.firstName,
          lastName: existingUser.lastName,
          languageCode: existingUser.languageCode,
          isPremium: existingUser.isPremium,
          timestamp: now,
        };

        this.db
          .query(
            `UPDATE telegram_users SET username = ?, first_name = ?,
               last_name = ?, is_premium = ?, language_code = ?, history = ?,
               updated_at = ?
             WHERE telegram_id = ?`,
          )
          .run(
            userData.username ?? null,
            userData.firstName ?? null,
            userData.lastName ?? null,
            userData.isPremium === true ? 1 : 0,
            userData.languageCode ?? null,
            JSON.stringify([...existingUser.history, historyEntry]),
            now.getTime(),
            userData.telegramId!,
          );
      }
    } else {
      this.db
        .query(
          `INSERT INTO telegram_users (id, telegram_id, username, first_name,
             last_name, is_bot, is_premium, language_code, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          newId(),
          userData.telegramId!,
          userData.username ?? null,
          userData.firstName ?? null,
          userData.lastName ?? null,
          userData.isBot ? 1 : 0,
          userData.isPremium === true ? 1 : 0,
          userData.languageCode ?? null,
          now.getTime(),
          now.getTime(),
        );
    }

    return (await this.findByTelegramId(userData.telegramId!))!;
  }
}
