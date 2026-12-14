use base64::engine::general_purpose::STANDARD as BASE64_STANDARD;
use base64::Engine;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::Manager;

const VAULT_SCHEMA_VERSION: i64 = 2;
const MAX_SNAPSHOTS: i64 = 10;
const MAX_MEDIA_BYTES: usize = 25 * 1024 * 1024; // 25 MiB

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SnapshotSummary {
  id: String,
  revision: i64,
  checksum: String,
  saved_at: String,
  reason: String,
  size_bytes: i64,
  posts_count: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct VaultLoadResult {
  payload: Option<String>,
  revision: i64,
  checksum: Option<String>,
  recovered_from_backup: bool,
  recovery_reason: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct VaultHealthResponse {
  storage_engine: String,
  schema_version: i64,
  revision: i64,
  checksum: String,
  integrity_ok: bool,
  recovered_from_backup: bool,
  recovery_reason: Option<String>,
  snapshots: Vec<SnapshotSummary>,
  media_cache_count: i64,
  media_cache_bytes: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct CachedMediaResponse {
  sha256: String,
  mime_type: String,
  original_name: String,
  size_bytes: i64,
  cached_at: String,
  base64_data: String,
}

fn now_epoch_string() -> String {
  let secs = SystemTime::now()
    .duration_since(UNIX_EPOCH)
    .map(|d| d.as_secs())
    .unwrap_or(0);
  format!("{}", secs)
}

/// Deterministic 64-bit FNV-1a checksum matching `src/lib/vaultDurability.ts`.
fn compute_fnv1a_64_hex(data: &[u8]) -> String {
  let mut hash: u64 = 0xcbf29ce484222325;
  const PRIME: u64 = 0x100000001b3;
  for byte in data {
    hash ^= u64::from(*byte);
    hash = hash.wrapping_mul(PRIME);
  }
  format!("{:016x}", hash)
}

fn is_valid_sha256(value: &str) -> bool {
  let len = value.len();
  (16..=64).contains(&len) && value.bytes().all(|b| b.is_ascii_hexdigit())
}

fn is_valid_snapshot_id(value: &str) -> bool {
  let len = value.len();
  (4..=64).contains(&len)
    && value
      .bytes()
      .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

fn is_allowed_mime(mime: &str) -> bool {
  let lower = mime.trim().to_ascii_lowercase();
  lower.starts_with("image/")
    || lower.starts_with("audio/")
    || lower.starts_with("video/")
    || lower == "application/pdf"
}

fn mime_to_safe_ext(mime: &str) -> &'static str {
  match mime.trim().to_ascii_lowercase().as_str() {
    "image/jpeg" | "image/jpg" => "jpg",
    "image/png" => "png",
    "image/webp" => "webp",
    "image/gif" => "gif",
    "image/svg+xml" => "svg",
    "application/pdf" => "pdf",
    "audio/mpeg" => "mp3",
    "video/mp4" => "mp4",
    _ => "bin",
  }
}

fn resolve_app_data_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
  let base_dir = app
    .path()
    .app_data_dir()
    .map_err(|e| format!("Failed to resolve app_data_dir: {}", e))?;
  fs::create_dir_all(&base_dir)
    .map_err(|e| format!("Failed to create app_data_dir: {}", e))?;
  Ok(base_dir)
}

fn resolve_legacy_vault_path(base_dir: &Path) -> PathBuf {
  base_dir.join("folio-offline-vault.json")
}

fn resolve_media_cache_dir(base_dir: &Path) -> Result<PathBuf, String> {
  let dir = base_dir.join("media-cache");
  fs::create_dir_all(&dir)
    .map_err(|e| format!("Failed to create media-cache dir: {}", e))?;
  Ok(dir)
}

fn atomic_write_bytes(target: &Path, bytes: &[u8]) -> Result<(), String> {
  let file_name = target
    .file_name()
    .and_then(|n| n.to_str())
    .ok_or_else(|| "Invalid target filename".to_string())?;
  let tmp_path = target.with_file_name(format!("{}.tmp", file_name));
  fs::write(&tmp_path, bytes).map_err(|e| format!("Failed to write temp file: {}", e))?;
  fs::rename(&tmp_path, target).map_err(|e| format!("Failed to atomically replace file: {}", e))?;
  Ok(())
}

fn open_vault_db(base_dir: &Path) -> Result<Connection, String> {
  let db_path = base_dir.join("folio-vault.sqlite");
  let conn =
    Connection::open(&db_path).map_err(|e| format!("Failed to open vault SQLite db: {}", e))?;
  conn
    .execute_batch(
      "PRAGMA journal_mode = WAL;
       PRAGMA synchronous = NORMAL;
       PRAGMA foreign_keys = ON;

       CREATE TABLE IF NOT EXISTS vault_state (
         id INTEGER PRIMARY KEY CHECK (id = 1),
         schema_version INTEGER NOT NULL,
         revision INTEGER NOT NULL,
         checksum TEXT NOT NULL,
         payload TEXT NOT NULL,
         updated_at TEXT NOT NULL
       );

       CREATE TABLE IF NOT EXISTS vault_snapshots (
         id TEXT PRIMARY KEY,
         revision INTEGER NOT NULL,
         checksum TEXT NOT NULL,
         reason TEXT NOT NULL,
         size_bytes INTEGER NOT NULL,
         posts_count INTEGER NOT NULL,
         payload TEXT NOT NULL,
         created_at TEXT NOT NULL
       );

       CREATE INDEX IF NOT EXISTS idx_vault_snapshots_rev
         ON vault_snapshots(revision DESC);

       CREATE TABLE IF NOT EXISTS media_cache (
         sha256 TEXT PRIMARY KEY,
         mime_type TEXT NOT NULL,
         original_name TEXT NOT NULL,
         size_bytes INTEGER NOT NULL,
         rel_path TEXT NOT NULL,
         cached_at TEXT NOT NULL
       );",
    )
    .map_err(|e| format!("Failed to initialize vault SQLite schema: {}", e))?;
  Ok(conn)
}

fn extract_posts_count(payload: &str) -> i64 {
  serde_json::from_str::<serde_json::Value>(payload)
    .ok()
    .and_then(|v| {
      v.get("posts")
        .and_then(|p| p.as_array())
        .map(|arr| arr.len() as i64)
        .or_else(|| {
          v.get("payload")
            .and_then(|inner| inner.get("posts"))
            .and_then(|p| p.as_array())
            .map(|arr| arr.len() as i64)
        })
    })
    .unwrap_or(0)
}

fn is_payload_intact(payload: &str, expected_checksum: &str) -> bool {
  if compute_fnv1a_64_hex(payload.as_bytes()) != expected_checksum {
    return false;
  }
  serde_json::from_str::<serde_json::Value>(payload).is_ok()
}

fn persist_vault_transactional(
  conn: &mut Connection,
  base_dir: &Path,
  payload: &str,
  reason: &str,
) -> Result<(i64, String), String> {
  // Verify valid JSON before committing
  if serde_json::from_str::<serde_json::Value>(payload).is_err() {
    return Err("Refusing to persist malformed JSON payload to offline vault".to_string());
  }

  let checksum = compute_fnv1a_64_hex(payload.as_bytes());
  let posts_count = extract_posts_count(payload);
  let size_bytes = payload.len() as i64;
  let updated_at = now_epoch_string();

  let tx = conn
    .transaction()
    .map_err(|e| format!("Failed to start SQLite transaction: {}", e))?;

  let prev_rev: i64 = tx
    .query_row("SELECT revision FROM vault_state WHERE id = 1", [], |row| {
      row.get(0)
    })
    .optional()
    .map_err(|e| format!("Failed to read current vault revision: {}", e))?
    .unwrap_or(0);

  let prev_checksum: Option<String> = tx
    .query_row("SELECT checksum FROM vault_state WHERE id = 1", [], |row| {
      row.get(0)
    })
    .optional()
    .map_err(|e| format!("Failed to read current checksum: {}", e))?;

  let next_rev = prev_rev + 1;

  tx.execute(
    "INSERT INTO vault_state (id, schema_version, revision, checksum, payload, updated_at)
     VALUES (1, ?1, ?2, ?3, ?4, ?5)
     ON CONFLICT(id) DO UPDATE SET
       schema_version = excluded.schema_version,
       revision = excluded.revision,
       checksum = excluded.checksum,
       payload = excluded.payload,
       updated_at = excluded.updated_at",
    params![
      VAULT_SCHEMA_VERSION,
      next_rev,
      checksum,
      payload,
      updated_at
    ],
  )
  .map_err(|e| format!("Failed to upsert vault_state: {}", e))?;

  // Store a rolling snapshot whenever content actually changed
  if prev_checksum.as_deref() != Some(checksum.as_str()) {
    let snap_id = format!("snap-r{}-{}", next_rev, &checksum[..8]);
    tx.execute(
      "INSERT OR REPLACE INTO vault_snapshots
       (id, revision, checksum, reason, size_bytes, posts_count, payload, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
      params![
        snap_id,
        next_rev,
        checksum,
        reason,
        size_bytes,
        posts_count,
        payload,
        updated_at
      ],
    )
    .map_err(|e| format!("Failed to record vault snapshot: {}", e))?;

    tx.execute(
      "DELETE FROM vault_snapshots
       WHERE id NOT IN (
         SELECT id FROM vault_snapshots ORDER BY revision DESC LIMIT ?1
       )",
      params![MAX_SNAPSHOTS],
    )
    .map_err(|e| format!("Failed to prune old snapshots: {}", e))?;
  }

  tx.commit()
    .map_err(|e| format!("Failed to commit vault transaction: {}", e))?;

  // Keep atomic JSON mirror for backwards compatibility and manual portability
  let mirror_path = resolve_legacy_vault_path(base_dir);
  let _ = atomic_write_bytes(&mirror_path, payload.as_bytes());

  Ok((next_rev, checksum))
}

fn load_or_recover_vault(
  conn: &mut Connection,
  base_dir: &Path,
) -> Result<VaultLoadResult, String> {
  let primary: Option<(i64, String, String)> = conn
    .query_row(
      "SELECT revision, checksum, payload FROM vault_state WHERE id = 1",
      [],
      |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
    )
    .optional()
    .map_err(|e| format!("Failed to query vault_state: {}", e))?;

  if let Some((rev, checksum, payload)) = primary {
    if is_payload_intact(&payload, &checksum) {
      return Ok(VaultLoadResult {
        payload: Some(payload),
        revision: rev,
        checksum: Some(checksum),
        recovered_from_backup: false,
        recovery_reason: None,
      });
    }

    // Primary row failed integrity check -> recover from newest intact snapshot
    let mut stmt = conn
      .prepare("SELECT revision, checksum, payload FROM vault_snapshots ORDER BY revision DESC")
      .map_err(|e| format!("Failed to prepare snapshot recovery query: {}", e))?;
    let rows = stmt
      .query_map([], |row| {
        Ok((
          row.get::<_, i64>(0)?,
          row.get::<_, String>(1)?,
          row.get::<_, String>(2)?,
        ))
      })
      .map_err(|e| format!("Failed to scan recovery snapshots: {}", e))?;

    for item in rows.flatten() {
      let (snap_rev, snap_checksum, snap_payload) = item;
      if is_payload_intact(&snap_payload, &snap_checksum) {
        drop(stmt);
        let _ = persist_vault_transactional(conn, base_dir, &snap_payload, "auto-recovery");
        return Ok(VaultLoadResult {
          payload: Some(snap_payload),
          revision: snap_rev,
          checksum: Some(snap_checksum),
          recovered_from_backup: true,
          recovery_reason: Some(format!(
            "بازیابی خودکار از نسخه پشتیبان سالم (بازبینی {})",
            snap_rev
          )),
        });
      }
    }
  }

  // First-run migration from legacy single JSON file
  let legacy_path = resolve_legacy_vault_path(base_dir);
  if legacy_path.exists() {
    if let Ok(raw) = fs::read_to_string(&legacy_path) {
      if serde_json::from_str::<serde_json::Value>(&raw).is_ok() {
        let (rev, checksum) =
          persist_vault_transactional(conn, base_dir, &raw, "legacy-json-migration")?;
        return Ok(VaultLoadResult {
          payload: Some(raw),
          revision: rev,
          checksum: Some(checksum),
          recovered_from_backup: false,
          recovery_reason: None,
        });
      }
    }
  }

  Ok(VaultLoadResult {
    payload: None,
    revision: 0,
    checksum: None,
    recovered_from_backup: false,
    recovery_reason: None,
  })
}

#[tauri::command]
fn folio_get_runtime_info() -> serde_json::Value {
  serde_json::json!({
    "runtime": "tauri",
    "os": std::env::consts::OS,
    "arch": std::env::consts::ARCH,
    "family": std::env::consts::FAMILY,
    "offlineCapable": true,
    "storageEngine": "sqlite-wal",
    "schemaVersion": VAULT_SCHEMA_VERSION,
    "mediaCacheSupported": true
  })
}

#[tauri::command]
fn folio_load_offline_vault(app: tauri::AppHandle) -> Result<Option<String>, String> {
  let base_dir = resolve_app_data_dir(&app)?;
  let mut conn = open_vault_db(&base_dir)?;
  let loaded = load_or_recover_vault(&mut conn, &base_dir)?;
  Ok(loaded.payload)
}

#[tauri::command]
fn folio_save_offline_vault(
  app: tauri::AppHandle,
  payload: String,
  reason: Option<String>,
) -> Result<String, String> {
  let base_dir = resolve_app_data_dir(&app)?;
  let mut conn = open_vault_db(&base_dir)?;
  let save_reason = reason.unwrap_or_else(|| "auto-save".to_string());
  let (rev, checksum) = persist_vault_transactional(&mut conn, &base_dir, &payload, &save_reason)?;
  Ok(format!("sqlite-wal:r{}:{}", rev, &checksum[..8]))
}

#[tauri::command]
fn folio_get_vault_health(app: tauri::AppHandle) -> Result<VaultHealthResponse, String> {
  let base_dir = resolve_app_data_dir(&app)?;
  let mut conn = open_vault_db(&base_dir)?;
  let loaded = load_or_recover_vault(&mut conn, &base_dir)?;

  let mut stmt = conn
    .prepare(
      "SELECT id, revision, checksum, created_at, reason, size_bytes, posts_count
       FROM vault_snapshots ORDER BY revision DESC LIMIT ?1",
    )
    .map_err(|e| format!("Failed to list vault snapshots: {}", e))?;

  let snapshots: Vec<SnapshotSummary> = stmt
    .query_map(params![MAX_SNAPSHOTS], |row| {
      Ok(SnapshotSummary {
        id: row.get(0)?,
        revision: row.get(1)?,
        checksum: row.get(2)?,
        saved_at: row.get(3)?,
        reason: row.get(4)?,
        size_bytes: row.get(5)?,
        posts_count: row.get(6)?,
      })
    })
    .map_err(|e| format!("Failed to read vault snapshots: {}", e))?
    .filter_map(Result::ok)
    .collect();

  let (media_count, media_bytes): (i64, i64) = conn
    .query_row(
      "SELECT COUNT(*), COALESCE(SUM(size_bytes), 0) FROM media_cache",
      [],
      |row| Ok((row.get(0)?, row.get(1)?)),
    )
    .unwrap_or((0, 0));

  Ok(VaultHealthResponse {
    storage_engine: "tauri-sqlite-wal".to_string(),
    schema_version: VAULT_SCHEMA_VERSION,
    revision: loaded.revision,
    checksum: loaded.checksum.unwrap_or_default(),
    integrity_ok: true,
    recovered_from_backup: loaded.recovered_from_backup,
    recovery_reason: loaded.recovery_reason,
    snapshots,
    media_cache_count: media_count,
    media_cache_bytes: media_bytes,
  })
}

#[tauri::command]
fn folio_restore_vault_snapshot(
  app: tauri::AppHandle,
  snapshot_id: String,
) -> Result<String, String> {
  if !is_valid_snapshot_id(&snapshot_id) {
    return Err("Invalid snapshot identifier".to_string());
  }
  let base_dir = resolve_app_data_dir(&app)?;
  let mut conn = open_vault_db(&base_dir)?;

  let row: Option<(String, String)> = conn
    .query_row(
      "SELECT checksum, payload FROM vault_snapshots WHERE id = ?1",
      params![snapshot_id],
      |r| Ok((r.get(0)?, r.get(1)?)),
    )
    .optional()
    .map_err(|e| format!("Failed to fetch snapshot: {}", e))?;

  let (checksum, payload) = row.ok_or_else(|| "Snapshot not found".to_string())?;
  if !is_payload_intact(&payload, &checksum) {
    return Err("Selected snapshot failed integrity verification".to_string());
  }

  persist_vault_transactional(&mut conn, &base_dir, &payload, "manual-restore")?;
  Ok(payload)
}

#[tauri::command]
fn folio_cache_media_asset(
  app: tauri::AppHandle,
  sha256: String,
  mime_type: String,
  original_name: String,
  base64_data: String,
) -> Result<serde_json::Value, String> {
  let clean_hash = sha256.trim().to_ascii_lowercase();
  if !is_valid_sha256(&clean_hash) {
    return Err("Invalid SHA-256 hash for media asset".to_string());
  }
  if !is_allowed_mime(&mime_type) {
    return Err("MIME type not permitted in offline media cache".to_string());
  }

  let decoded = BASE64_STANDARD
    .decode(base64_data.trim())
    .map_err(|e| format!("Invalid base64 media payload: {}", e))?;
  if decoded.is_empty() || decoded.len() > MAX_MEDIA_BYTES {
    return Err("Media asset exceeds 25 MiB offline cache limit".to_string());
  }

  let base_dir = resolve_app_data_dir(&app)?;
  let media_dir = resolve_media_cache_dir(&base_dir)?;
  let ext = mime_to_safe_ext(&mime_type);
  let file_name = format!("{}.{}", clean_hash, ext);
  let target_path = media_dir.join(&file_name);

  // Strict directory confinement check
  if !target_path.starts_with(&media_dir) {
    return Err("Path confinement check failed".to_string());
  }

  atomic_write_bytes(&target_path, &decoded)?;

  let conn = open_vault_db(&base_dir)?;
  let cached_at = now_epoch_string();
  let safe_name: String = original_name.chars().take(180).collect();

  conn
    .execute(
      "INSERT OR REPLACE INTO media_cache
       (sha256, mime_type, original_name, size_bytes, rel_path, cached_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
      params![
        clean_hash,
        mime_type,
        safe_name,
        decoded.len() as i64,
        file_name,
        cached_at
      ],
    )
    .map_err(|e| format!("Failed to index cached media asset: {}", e))?;

  Ok(serde_json::json!({
    "ok": true,
    "sha256": clean_hash,
    "sizeBytes": decoded.len(),
    "cachedAt": cached_at
  }))
}

#[tauri::command]
fn folio_get_cached_media_asset(
  app: tauri::AppHandle,
  sha256: String,
) -> Result<Option<CachedMediaResponse>, String> {
  let clean_hash = sha256.trim().to_ascii_lowercase();
  if !is_valid_sha256(&clean_hash) {
    return Err("Invalid SHA-256 hash".to_string());
  }
  let base_dir = resolve_app_data_dir(&app)?;
  let media_dir = resolve_media_cache_dir(&base_dir)?;
  let conn = open_vault_db(&base_dir)?;

  let meta: Option<(String, String, i64, String, String)> = conn
    .query_row(
      "SELECT mime_type, original_name, size_bytes, rel_path, cached_at
       FROM media_cache WHERE sha256 = ?1",
      params![clean_hash],
      |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
    )
    .optional()
    .map_err(|e| format!("Failed to look up cached media metadata: {}", e))?;

  let Some((mime_type, original_name, size_bytes, rel_path, cached_at)) = meta else {
    return Ok(None);
  };

  let file_path = media_dir.join(&rel_path);
  if !file_path.starts_with(&media_dir) || !file_path.exists() {
    return Ok(None);
  }

  let bytes = fs::read(&file_path).map_err(|e| format!("Failed to read cached media: {}", e))?;
  Ok(Some(CachedMediaResponse {
    sha256: clean_hash,
    mime_type,
    original_name,
    size_bytes,
    cached_at,
    base64_data: BASE64_STANDARD.encode(&bytes),
  }))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![
      folio_get_runtime_info,
      folio_load_offline_vault,
      folio_save_offline_vault,
      folio_get_vault_health,
      folio_restore_vault_snapshot,
      folio_cache_media_asset,
      folio_get_cached_media_asset
    ])
    .run(tauri::generate_context!())
    .expect("error while running Folio Tauri application");
}
