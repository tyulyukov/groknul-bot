CREATE TABLE IF NOT EXISTS telegram_users (
  id            TEXT PRIMARY KEY,
  telegram_id   INTEGER NOT NULL UNIQUE,
  username      TEXT,
  first_name    TEXT,
  last_name     TEXT,
  is_bot        INTEGER NOT NULL DEFAULT 0,
  is_premium    INTEGER,
  language_code TEXT,
  history       TEXT NOT NULL DEFAULT '[]',
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS messages (
  id                            TEXT PRIMARY KEY,
  telegram_id                   INTEGER NOT NULL,
  chat_telegram_id              INTEGER NOT NULL,
  user_telegram_id              INTEGER NOT NULL,
  text                          TEXT,
  text_lower                    TEXT,
  context                       TEXT,
  file_name                     TEXT,
  reply_to_message_telegram_id  INTEGER,
  reply_quote_text              TEXT,
  sent_at                       INTEGER NOT NULL,
  edit_date                     INTEGER,
  edits                         TEXT NOT NULL DEFAULT '[]',
  reactions                     TEXT NOT NULL DEFAULT '[]',
  message_type                  TEXT NOT NULL,
  delivery_format               TEXT,
  delivery_text                 TEXT,
  delivery_fallback_reason      TEXT,
  is_deleted                    INTEGER,
  deleted_at                    INTEGER,
  forward_origin                TEXT,
  forward_from_user_telegram_id INTEGER,
  payload                       TEXT,
  created_at                    INTEGER NOT NULL,
  updated_at                    INTEGER NOT NULL,
  UNIQUE (chat_telegram_id, telegram_id)
) STRICT;
CREATE INDEX IF NOT EXISTS messages_chat_sent_idx ON messages (chat_telegram_id, sent_at);

CREATE TABLE IF NOT EXISTS summaries (
  id               TEXT PRIMARY KEY,
  chat_telegram_id INTEGER NOT NULL,
  level            INTEGER NOT NULL,
  idx              INTEGER NOT NULL,
  summary          TEXT NOT NULL,
  start_sent_at    INTEGER,
  end_sent_at      INTEGER,
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL,
  UNIQUE (chat_telegram_id, level, idx)
) STRICT;

CREATE TABLE IF NOT EXISTS memories (
  id                         TEXT PRIMARY KEY,
  chat_telegram_id           INTEGER NOT NULL,
  added_by_user_telegram_id  INTEGER NOT NULL,
  text                       TEXT NOT NULL,
  text_lower                 TEXT NOT NULL,
  source_message_telegram_id INTEGER,
  created_at                 INTEGER NOT NULL,
  updated_at                 INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS memories_chat_created_idx ON memories (chat_telegram_id, created_at);

CREATE TABLE IF NOT EXISTS codex_auth (
  id         TEXT PRIMARY KEY,
  data       TEXT NOT NULL,
  updated_at INTEGER NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS sessions (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
) STRICT;
