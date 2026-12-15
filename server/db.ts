import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';
import type { TeamServerKeyConfig } from '../src/types/folio';

export const DATA_DIR = process.env.FOLIO_DATA_DIR
  ? path.resolve(process.env.FOLIO_DATA_DIR)
  : path.resolve(process.cwd(), 'data');
export const MINIO_BUCKET_DIR = path.join(DATA_DIR, 'minio-bucket', 'folio-media-vault');

fs.mkdirSync(MINIO_BUCKET_DIR, { recursive: true });

export const db = new Database(path.join(DATA_DIR, 'folio.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

// ============================================================================
// DATABASE INITIALIZATION (Mirrors prisma/schema.prisma)
// ============================================================================
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'EDITOR',
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS field_definitions (
    id TEXT PRIMARY KEY,
    name TEXT UNIQUE NOT NULL,
    label TEXT NOT NULL,
    type TEXT NOT NULL,
    is_default INTEGER NOT NULL DEFAULT 0,
    is_required INTEGER NOT NULL DEFAULT 0,
    options TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS tags (
    id TEXT PRIMARY KEY,
    name TEXT UNIQUE NOT NULL,
    slug TEXT UNIQUE NOT NULL,
    color TEXT NOT NULL DEFAULT '#9A3412',
    description TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS posts (
    id TEXT PRIMARY KEY,
    slug TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    cover_image TEXT,
    status TEXT NOT NULL DEFAULT 'DRAFT',
    direction TEXT NOT NULL DEFAULT 'LTR',
    justify_paragraphs INTEGER NOT NULL DEFAULT 0,
    content_blocks TEXT NOT NULL,
    raw_markdown TEXT NOT NULL,
    obsidian_folder TEXT,
    author_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    published_at TEXT,
    FOREIGN KEY (author_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS post_field_values (
    id TEXT PRIMARY KEY,
    post_id TEXT NOT NULL,
    field_definition_id TEXT NOT NULL,
    string_value TEXT,
    number_value REAL,
    date_value TEXT,
    keyword_value TEXT,
    UNIQUE(post_id, field_definition_id),
    FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
    FOREIGN KEY (field_definition_id) REFERENCES field_definitions(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS media_assets (
    id TEXT PRIMARY KEY,
    sha256_hash TEXT UNIQUE NOT NULL,
    original_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    storage_key TEXT NOT NULL,
    public_url TEXT NOT NULL,
    uploaded_by TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS post_media_links (
    id TEXT PRIMARY KEY,
    post_id TEXT NOT NULL,
    media_asset_id TEXT NOT NULL,
    usage_context TEXT NOT NULL DEFAULT 'attachment',
    caption TEXT,
    UNIQUE(post_id, media_asset_id, usage_context),
    FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
    FOREIGN KEY (media_asset_id) REFERENCES media_assets(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS post_tags (
    post_id TEXT NOT NULL,
    tag_id TEXT NOT NULL,
    PRIMARY KEY (post_id, tag_id),
    FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
    FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS document_locks (
    post_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    username TEXT NOT NULL,
    display_name TEXT NOT NULL,
    acquired_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    username TEXT NOT NULL,
    action TEXT NOT NULL,
    details TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS visitor_profiles (
    cookie_hash TEXT PRIMARY KEY,
    consent_accepted INTEGER NOT NULL DEFAULT 0,
    consent_accepted_at TEXT,
    preferences_json TEXT NOT NULL DEFAULT '{}',
    tag_affinity_json TEXT NOT NULL DEFAULT '{}',
    first_seen_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS visitor_reading_history (
    cookie_hash TEXT NOT NULL,
    post_id TEXT NOT NULL,
    view_count INTEGER NOT NULL DEFAULT 1,
    total_dwell_seconds INTEGER NOT NULL DEFAULT 0,
    max_scroll_pct INTEGER NOT NULL DEFAULT 0,
    is_liked INTEGER NOT NULL DEFAULT 0,
    first_read_at TEXT NOT NULL,
    last_read_at TEXT NOT NULL,
    PRIMARY KEY (cookie_hash, post_id),
    FOREIGN KEY (cookie_hash) REFERENCES visitor_profiles(cookie_hash) ON DELETE CASCADE,
    FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS visitor_events (
    id TEXT PRIMARY KEY,
    cookie_hash TEXT NOT NULL,
    category TEXT NOT NULL,
    action TEXT NOT NULL,
    target_id TEXT,
    metadata_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    FOREIGN KEY (cookie_hash) REFERENCES visitor_profiles(cookie_hash) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS reader_notes (
    id TEXT PRIMARY KEY,
    cookie_hash TEXT NOT NULL,
    user_id TEXT,
    post_id TEXT NOT NULL,
    selected_text TEXT NOT NULL,
    note_text TEXT NOT NULL DEFAULT '',
    color TEXT NOT NULL DEFAULT 'amber',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS team_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`);

// Safe idempotent column migrations for linking cookies with user profiles & post moderation queue
try {
  const userCols = db.prepare(`PRAGMA table_info(users)`).all() as { name: string }[];
  if (!userCols.some((c) => c.name === 'linked_cookie_hash')) {
    db.prepare(`ALTER TABLE users ADD COLUMN linked_cookie_hash TEXT`).run();
  }
  const vpCols = db.prepare(`PRAGMA table_info(visitor_profiles)`).all() as { name: string }[];
  if (!vpCols.some((c) => c.name === 'user_id')) {
    db.prepare(`ALTER TABLE visitor_profiles ADD COLUMN user_id TEXT`).run();
  }
  const vhCols = db.prepare(`PRAGMA table_info(visitor_reading_history)`).all() as { name: string }[];
  if (!vhCols.some((c) => c.name === 'last_scroll_pct')) {
    db.prepare(`ALTER TABLE visitor_reading_history ADD COLUMN last_scroll_pct INTEGER NOT NULL DEFAULT 0`).run();
  }
  if (!vhCols.some((c) => c.name === 'is_read_later')) {
    db.prepare(`ALTER TABLE visitor_reading_history ADD COLUMN is_read_later INTEGER NOT NULL DEFAULT 0`).run();
  }
  if (!vhCols.some((c) => c.name === 'read_later_added_at')) {
    db.prepare(`ALTER TABLE visitor_reading_history ADD COLUMN read_later_added_at TEXT`).run();
  }
  const postCols = db.prepare(`PRAGMA table_info(posts)`).all() as { name: string }[];
  if (!postCols.some((c) => c.name === 'review_note')) {
    db.prepare(`ALTER TABLE posts ADD COLUMN review_note TEXT`).run();
  }
  if (!postCols.some((c) => c.name === 'reviewed_by')) {
    db.prepare(`ALTER TABLE posts ADD COLUMN reviewed_by TEXT`).run();
  }
  if (!postCols.some((c) => c.name === 'reviewed_at')) {
    db.prepare(`ALTER TABLE posts ADD COLUMN reviewed_at TEXT`).run();
  }
  if (!postCols.some((c) => c.name === 'submitted_at')) {
    db.prepare(`ALTER TABLE posts ADD COLUMN submitted_at TEXT`).run();
  }
} catch {
  // ignore if columns already exist
}

// Feed, filter, and hydration indexes (docs/server-side-pagination.md)
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_posts_feed
    ON posts(status, published_at DESC, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_posts_slug
    ON posts(slug);
  CREATE INDEX IF NOT EXISTS idx_post_tags_tag
    ON post_tags(tag_id, post_id);
  CREATE INDEX IF NOT EXISTS idx_post_tags_post
    ON post_tags(post_id);
  CREATE INDEX IF NOT EXISTS idx_pfv_post
    ON post_field_values(post_id);
  CREATE INDEX IF NOT EXISTS idx_pfv_field
    ON post_field_values(field_definition_id);
  CREATE INDEX IF NOT EXISTS idx_locks_post
    ON document_locks(post_id);
  CREATE INDEX IF NOT EXISTS idx_history_cookie
    ON visitor_reading_history(cookie_hash, last_read_at DESC);
  CREATE INDEX IF NOT EXISTS idx_notes_cookie
    ON reader_notes(cookie_hash, created_at DESC);

  CREATE VIRTUAL TABLE IF NOT EXISTS posts_fts USING fts5(
    post_id UNINDEXED,
    status UNINDEXED,
    title,
    subtitle,
    subsubtitle,
    excerpt,
    body,
    tags,
    type,
    tokenize = 'unicode61'
  );

  CREATE TRIGGER IF NOT EXISTS trg_posts_fts_delete AFTER DELETE ON posts BEGIN
    DELETE FROM posts_fts WHERE post_id = old.id;
  END;
`);

export const DEFAULT_ADMIN_MASTER_KEY =
  process.env.FOLIO_ADMIN_MASTER_KEY || 'FOLIO-ADMIN-MASTER-2026';
export const DEFAULT_WRITER_INVITE_KEY =
  process.env.FOLIO_WRITER_INVITE_KEY || 'FOLIO-WRITER-INVITE-2026';

export function ensureTeamSettingsSeeded() {
  const now = new Date().toISOString();
  const upsert = db.prepare(
    `INSERT OR IGNORE INTO team_settings (key, value, updated_at) VALUES (?, ?, ?)`
  );
  upsert.run('admin_master_key', DEFAULT_ADMIN_MASTER_KEY, now);
  upsert.run('writer_invite_key', DEFAULT_WRITER_INVITE_KEY, now);
  upsert.run('require_review_for_writers', '1', now);
}

ensureTeamSettingsSeeded();

export function getTeamSettings(): TeamServerKeyConfig {
  const rows = db.prepare(`SELECT key, value, updated_at FROM team_settings`).all() as {
    key: string;
    value: string;
    updated_at: string;
  }[];
  const map: Record<string, string> = {};
  let latestUpdated = new Date().toISOString();
  for (const r of rows) {
    map[r.key] = r.value;
    if (r.updated_at > latestUpdated) latestUpdated = r.updated_at;
  }
  return {
    adminMasterKey: map.admin_master_key || DEFAULT_ADMIN_MASTER_KEY,
    writerInviteKey: map.writer_invite_key || DEFAULT_WRITER_INVITE_KEY,
    requireReviewForWriters: map.require_review_for_writers !== '0',
    updatedAt: latestUpdated,
  };
}
