import { databaseConnection } from './connection.js';
import { TelegramUserModel } from './models/TelegramUser.js';
import { MessageModel } from './models/Message.js';
import { SummaryModel } from './models/Summary.js';
import { MemoryModel } from './models/Memory.js';
import { CodexAuthModel } from './models/CodexAuth.js';
import logger from '../common/logger.js';

export class Database {
  private telegramUserModel: TelegramUserModel | null = null;
  private messageModel: MessageModel | null = null;
  private summaryModel: SummaryModel | null = null;
  private memoryModel: MemoryModel | null = null;
  private codexAuthModel: CodexAuthModel | null = null;

  async initialize(): Promise<void> {
    const db = await databaseConnection.connect();

    this.telegramUserModel = new TelegramUserModel(db);
    this.messageModel = new MessageModel(db);
    this.summaryModel = new SummaryModel(db);
    this.memoryModel = new MemoryModel(db);
    this.codexAuthModel = new CodexAuthModel(db);

    await this.hydrateCodexAuthCache();

    logger.info('Database models initialized successfully');
  }

  private async hydrateCodexAuthCache(): Promise<void> {
    try {
      await this.codexAuthModel!.get();
    } catch (error) {
      logger.error(error, 'Failed to hydrate Codex auth cache');
    }
  }

  getTelegramUserModel(): TelegramUserModel {
    if (!this.telegramUserModel) {
      throw new Error('Database not initialized. Call initialize() first.');
    }
    return this.telegramUserModel;
  }

  getMessageModel(): MessageModel {
    if (!this.messageModel) {
      throw new Error('Database not initialized. Call initialize() first.');
    }
    return this.messageModel;
  }

  getSummaryModel(): SummaryModel {
    if (!this.summaryModel) {
      throw new Error('Database not initialized. Call initialize() first.');
    }
    return this.summaryModel;
  }

  getMemoryModel(): MemoryModel {
    if (!this.memoryModel) {
      throw new Error('Database not initialized. Call initialize() first.');
    }
    return this.memoryModel;
  }

  getCodexAuthModel(): CodexAuthModel {
    if (!this.codexAuthModel) {
      throw new Error('Database not initialized. Call initialize() first.');
    }
    return this.codexAuthModel;
  }

  tryGetCodexAuthModel(): CodexAuthModel | null {
    return this.codexAuthModel;
  }

  async disconnect(): Promise<void> {
    await databaseConnection.disconnect();
  }
}

export const database = new Database();
