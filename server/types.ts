import type { Request } from 'express';
import type { FieldValueType, PostStatus, TextDirection, UserRole } from '../src/types/folio';

export interface SessionPayload {
  userId: string;
  username: string;
  displayName: string;
  role: UserRole;
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  user?: SessionPayload | null;
}

export interface CountRow {
  count: number;
}

export interface IdRow {
  id: string;
}

export interface UserRow {
  id: string;
  username: string;
  display_name: string;
  password_hash: string;
  role: UserRole;
  is_active: number;
  created_at: string;
  linked_cookie_hash?: string | null;
}

export interface FieldDefinitionRow {
  id: string;
  name: string;
  label: string;
  type: FieldValueType;
  is_default: number;
  is_required: number;
  options: string | null;
  created_at: string;
}

export interface TagRow {
  id: string;
  name: string;
  slug: string;
  color: string;
  description: string | null;
  created_at: string;
  post_count?: number;
}

export interface PostRow {
  id: string;
  slug: string;
  title: string;
  cover_image: string | null;
  status: PostStatus;
  direction: TextDirection;
  justify_paragraphs: number;
  content_blocks: string;
  raw_markdown?: string;
  obsidian_folder: string | null;
  author_id: string;
  author_name: string;
  author_username: string;
  review_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  submitted_at: string | null;
  created_at: string;
  updated_at: string;
  published_at: string | null;
}

export interface PostFieldValueJoinedRow {
  id: string;
  post_id: string;
  field_definition_id: string;
  string_value: string | null;
  number_value: number | null;
  date_value: string | null;
  keyword_value: string | null;
  field_name: string;
  field_type: FieldValueType;
}

export interface PostTagJoinedRow {
  post_id: string;
  name: string;
}

export interface DocumentLockRow {
  post_id: string;
  user_id: string;
  username: string;
  display_name: string;
  acquired_at: string;
  expires_at: string;
}

export interface MediaAssetRow {
  id: string;
  sha256_hash: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  storage_key: string;
  public_url: string;
  uploaded_by: string;
  created_at: string;
}

export interface PostMediaLinkJoinedRow {
  media_asset_id: string;
  post_id: string;
  post_title: string;
  post_slug: string;
  usage_context: string;
}

export interface AuditLogRow {
  id: string;
  user_id: string | null;
  username: string;
  action: string;
  details: string;
  created_at: string;
}

export interface VisitorProfileRow {
  cookie_hash: string;
  consent_accepted: number;
  consent_accepted_at: string | null;
  preferences_json: string;
  tag_affinity_json: string;
  first_seen_at: string;
  last_seen_at: string;
  user_id?: string | null;
}

export interface VisitorReadingHistoryRow {
  cookie_hash: string;
  post_id: string;
  view_count: number;
  total_dwell_seconds: number;
  max_scroll_pct: number;
  last_scroll_pct?: number;
  is_liked: number;
  is_read_later?: number;
  read_later_added_at?: string | null;
  first_read_at: string;
  last_read_at: string;
}

export interface VisitorEventRow {
  id: string;
  cookie_hash: string;
  category: string;
  action: string;
  target_id: string | null;
  metadata_json: string;
  created_at: string;
}

export interface ReaderNoteRow {
  id: string;
  cookie_hash: string;
  user_id: string | null;
  post_id: string;
  post_title?: string | null;
  selected_text: string;
  note_text: string;
  color: 'amber' | 'terracotta' | 'sage' | 'indigo';
  created_at: string;
  updated_at: string;
}
