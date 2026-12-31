import dotenv from 'dotenv';
import path from 'node:path';
import {
  DEFAULT_MEDIA_MAX_TRANSCRIPT_CHARS,
  MAX_VIDEO_CONTEXT_FRAMES,
  normalizeMediaTextLimit,
  normalizeVideoContextFrameLimit,
} from './media-context.js';

dotenv.config();

export interface Config {
  telegram: {
    apiKey: string;
    mode: 'webhook' | 'polling';
    webhookUrl?: string;
    webhookSecret?: string;
    webhookTimeoutMs: number;
    serverHost: string;
    serverPort: number;
    adminIds: number[];
    ambient: {
      enabled: boolean;
      probability: number;
      imageProbability: number;
      minCooldownSec: number;
      minGapMessages: number;
      maxContextAgeMinutes: number;
    };
  };
  openRouter: {
    apiKey: string;
    models: {
      reply: string;
      agent: string;
      archiveAgent: string;
      image: string;
      summary: string;
      vision: string;
    };
  };
  codex: {
    ownerTelegramId: number;
    issuer: string;
    clientId: string;
    chatgptBaseUrl: string;
    devicePollMaxMs: number;
  };
  searxng: {
    pythonPath?: string;
    baseUrl: string;
    timeoutMs: number;
    maxResults: number;
    cacheTtlMs: number;
    perChatRateLimit: {
      windowMs: number;
      maxRequests: number;
    };
  };
  agent: {
    maxToolCalls: number;
    archive: {
      maxToolCalls: number;
      maxMessages: number;
      maxTokens: number;
    };
    context: {
      maxMessages: number;
      maxChars: number;
      maxResults: number;
    };
  };
  media: {
    tempDir: string;
    maxVideoFrames: number;
    maxTranscriptChars: number;
    downloadTimeoutMs: number;
    whisperPythonPath: string;
    whisperScriptPath: string;
    whisperModel: string;
    whisperTimeoutMs: number;
    ffmpegPath: string;
    ffprobePath: string;
    ffmpegTimeoutMs: number;
  };
  database: {
    path: string;
    importMongoUri?: string;
  };
}

type EnvSource = Record<string, string | undefined>;

const getRequiredEnvVar = (env: EnvSource, name: string): string => {
  const value = env[name];

  if (!value) {
    throw new Error(`Environment variable ${name} is required but not set`);
  }

  return value;
};

const parseInteger = (
  env: EnvSource,
  name: string,
  defaultValue: number,
): number => {
  const raw = env[name];
  if (!raw) return defaultValue;

  const value = Number.parseInt(raw, 10);
  return Number.isFinite(value) ? value : defaultValue;
};

const parseFloatValue = (
  env: EnvSource,
  name: string,
  defaultValue: number,
): number => {
  const raw = env[name];
  if (!raw) return defaultValue;

  const value = Number.parseFloat(raw);
  return Number.isFinite(value) ? value : defaultValue;
};

const parseTelegramMode = (value?: string): 'webhook' | 'polling' =>
  value === 'webhook' ? 'webhook' : 'polling';

export const createConfig = (env: EnvSource): Config => ({
  telegram: {
    apiKey: getRequiredEnvVar(env, 'TELEGRAM_BOT_API_KEY'),
    mode: parseTelegramMode(env.TELEGRAM_BOT_MODE),
    webhookUrl: env.TELEGRAM_BOT_WEBHOOK_URL,
    webhookSecret: env.TELEGRAM_BOT_WEBHOOK_SECRET,
    webhookTimeoutMs: parseInteger(
      env,
      'TELEGRAM_BOT_WEBHOOK_TIMEOUT_MS',
      9_000,
    ),
    serverHost: env.TELEGRAM_BOT_SERVER_HOST || '0.0.0.0',
    serverPort: parseInteger(env, 'TELEGRAM_BOT_SERVER_PORT', 3000),
    adminIds: (env.TELEGRAM_BOT_ADMIN_IDS || '')
      .split(',')
      .map((v) => v.trim())
      .filter((v) => v.length > 0)
      .map((v) => Number(v))
      .filter((v) => Number.isFinite(v)),
    ambient: {
      enabled:
        String(env.TELEGRAM_BOT_AMBIENT_ENABLED).toLowerCase() === 'true',
      probability: parseFloatValue(
        env,
        'TELEGRAM_BOT_AMBIENT_PROBABILITY',
        0.03,
      ),
      imageProbability: parseFloatValue(
        env,
        'TELEGRAM_BOT_AMBIENT_IMAGE_PROBABILITY',
        0.05,
      ),
      minCooldownSec: parseInteger(
        env,
        'TELEGRAM_BOT_AMBIENT_MIN_COOLDOWN_SEC',
        180,
      ),
      minGapMessages: parseInteger(
        env,
        'TELEGRAM_BOT_AMBIENT_MIN_GAP_MESSAGES',
        40,
      ),
      maxContextAgeMinutes: parseInteger(
        env,
        'TELEGRAM_BOT_AMBIENT_MAX_CONTEXT_AGE_MINUTES',
        90,
      ),
    },
  },
  openRouter: {
    apiKey: getRequiredEnvVar(env, 'OPENROUTER_API_KEY'),
    models: {
      reply: env.OPENROUTER_REPLY_MODEL || 'openai/gpt-6.1-sol',
      agent: env.OPENROUTER_AGENT_MODEL || 'openai/gpt-6.1-sol',
      archiveAgent: env.OPENROUTER_ARCHIVE_AGENT_MODEL || 'openai/gpt-6-luna',
      image: env.OPENROUTER_IMAGE_MODEL || 'openai/gpt-5.4-image-2',
      summary: env.OPENROUTER_SUMMARY_MODEL || 'openai/gpt-6-luna',
      vision: env.OPENROUTER_VISION_MODEL || 'openai/gpt-6-luna',
    },
  },
  codex: {
    ownerTelegramId: 870_452_692,
    issuer: env.CODEX_OAUTH_ISSUER || 'https://auth.openai.com',
    clientId: env.CODEX_OAUTH_CLIENT_ID || 'app_EMoamEEZ73f0CkXaXp7hrann',
    chatgptBaseUrl:
      env.CODEX_CHATGPT_BASE_URL || 'https://chatgpt.com/backend-api',
    devicePollMaxMs: parseInteger(
      env,
      'CODEX_OAUTH_DEVICE_POLL_MAX_MS',
      15 * 60 * 1000,
    ),
  },
  searxng: {
    pythonPath: env.SEARXNG_PYTHON_PATH,
    baseUrl: env.SEARXNG_BASE_URL || 'http://127.0.0.1:8080',
    timeoutMs: parseInteger(env, 'SEARXNG_TIMEOUT_MS', 8000),
    maxResults: parseInteger(env, 'SEARXNG_MAX_RESULTS', 5),
    cacheTtlMs: parseInteger(env, 'SEARXNG_CACHE_TTL_MS', 10 * 60 * 1000),
    perChatRateLimit: {
      windowMs: parseInteger(env, 'SEARXNG_RATE_LIMIT_WINDOW_MS', 60_000),
      maxRequests: parseInteger(env, 'SEARXNG_RATE_LIMIT_MAX_REQUESTS', 6),
    },
  },
  agent: {
    maxToolCalls: parseInteger(env, 'AGENT_MAX_TOOL_CALLS', 10),
    archive: {
      maxToolCalls: parseInteger(env, 'AGENT_ARCHIVE_MAX_TOOL_CALLS', 50),
      maxMessages: parseInteger(env, 'AGENT_ARCHIVE_MAX_MESSAGES', 1_000),
      maxTokens: parseInteger(env, 'AGENT_ARCHIVE_MAX_TOKENS', 2_200),
    },
    context: {
      maxMessages: parseInteger(env, 'AGENT_CONTEXT_MAX_MESSAGES', 80),
      maxChars: parseInteger(env, 'AGENT_CONTEXT_MAX_CHARS', 24_000),
      maxResults: parseInteger(env, 'AGENT_CONTEXT_MAX_RESULTS', 30),
    },
  },
  media: {
    tempDir: env.MEDIA_TEMP_DIR || '/tmp/groknul-bot-media',
    maxVideoFrames: normalizeVideoContextFrameLimit(
      parseInteger(env, 'MEDIA_MAX_VIDEO_FRAMES', MAX_VIDEO_CONTEXT_FRAMES),
    ),
    maxTranscriptChars: normalizeMediaTextLimit(
      parseInteger(
        env,
        'MEDIA_MAX_TRANSCRIPT_CHARS',
        DEFAULT_MEDIA_MAX_TRANSCRIPT_CHARS,
      ),
    ),
    downloadTimeoutMs: parseInteger(env, 'MEDIA_DOWNLOAD_TIMEOUT_MS', 60_000),
    whisperPythonPath:
      env.WHISPER_PYTHON_PATH || '/opt/whisper-venv/bin/python',
    whisperScriptPath:
      env.WHISPER_SCRIPT_PATH ||
      path.join(process.cwd(), 'scripts', 'transcribe-media.py'),
    whisperModel: env.WHISPER_MODEL || 'base',
    whisperTimeoutMs: parseInteger(env, 'WHISPER_TIMEOUT_MS', 120_000),
    ffmpegPath: env.FFMPEG_PATH || 'ffmpeg',
    ffprobePath: env.FFPROBE_PATH || 'ffprobe',
    ffmpegTimeoutMs: parseInteger(env, 'FFMPEG_TIMEOUT_MS', 60_000),
  },
  database: {
    path: env.SQLITE_PATH || '/data/groknul.db',
    importMongoUri: env.MONGODB_URI,
  },
});

export const config: Config = createConfig(process.env);
