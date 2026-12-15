export type UserRole = 'ADMIN' | 'EDITOR' | 'READER';

export interface UserRecord {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  linkedCookieHash?: string | null;
}

export type FieldValueType = 'STRING' | 'NUMBER' | 'DATE' | 'KEYWORD';

export interface FieldDefinition {
  id: string;
  name: string;        // e.g. "subtitle", "type", "subSubtitle", "abstract", "resources"
  label: string;       // e.g. "Subtitle", "Type (Tag-Based)", "Abstract", "Issue Date", "Discipline"
  type: FieldValueType;
  isDefault: boolean;  // true for "description"
  isRequired: boolean;
  options?: string[];  // optional suggested keywords
  createdAt: string;
}

export interface TagRecord {
  id: string;
  name: string;
  slug: string;
  color: string;
  description?: string;
  postCount?: number;
}

export type BlockAlignment = 'left' | 'center' | 'right' | 'justify';
export type MediaAlignment = 'left' | 'center' | 'right' | 'full';
export type TextDirection = 'LTR' | 'RTL' | 'AUTO';

export interface MediaGroupItem {
  id: string;
  mediaAssetId?: string;
  url: string;
  caption: string;
  alt: string;
  mimeType?: string;
  originalName?: string;
  sha256Hash?: string;
}

export type CalloutVariant =
  | 'note'
  | 'info'
  | 'tip'
  | 'success'
  | 'warning'
  | 'danger'
  | 'quote'
  | 'example'
  | 'bug';

export type PlateBlockType =
  | 'paragraph'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'h4'
  | 'h5'
  | 'h6'
  | 'blockquote'
  | 'callout'
  | 'code'
  | 'math'
  | 'mermaid'
  | 'media'
  | 'media-group'
  | 'table'
  | 'ul'
  | 'ol'
  | 'divider';

export interface PlateBlock {
  id: string;
  type: PlateBlockType;
  content: string; // Rich inline markdown / text with [[WikiLinks]], **bold**, *italic*, `code`, #tags, [key:: val]
  direction?: TextDirection;
  align?: BlockAlignment;
  justify?: boolean;
  // For callout blocks
  calloutVariant?: CalloutVariant;
  calloutTitle?: string;
  // For single media blocks
  mediaUrl?: string;
  mediaCaption?: string;
  mediaAlt?: string;
  mediaWidth?: number; // percentage 25 - 100
  mediaAlign?: MediaAlignment;
  mediaAssetId?: string;
  // For media-group blocks (auto-grouped consecutive media items, max 4 visible cells + +N badge)
  mediaItems?: MediaGroupItem[];
  // For table blocks
  tableRows?: string[][];
  // For list blocks
  listItems?: { text: string; checked?: boolean }[];
  // For code blocks
  language?: string;
}

export interface PostFieldValueMap {
  [fieldName: string]: string | number | null;
}

export interface DocumentLockInfo {
  postId: string;
  userId: string;
  username: string;
  displayName: string;
  acquiredAt: string;
  expiresAt: string;
}

export type PostStatus = 'DRAFT' | 'PENDING_REVIEW' | 'REJECTED' | 'RELEASED';

export interface PostRecord {
  id: string;
  slug: string;
  title: string;
  coverImage: string | null;
  status: PostStatus;
  direction: TextDirection;
  justifyParagraphs: boolean;
  contentBlocks: PlateBlock[];
  rawMarkdown: string;
  /** Precomputed card badge count; present on summary projections. */
  mediaPlateCount?: number;
  /** Lightweight graph metadata; present on summary projections. */
  blockCount?: number;
  inlineTags?: string[];
  inlineTagCounts?: Record<string, number>;
  outgoingWikiLinks?: string[];
  outgoingWikiSnippets?: Record<string, string>;
  obsidianFolder?: string | null;
  authorId: string;
  authorName: string;
  authorUsername: string;
  fields: PostFieldValueMap; // includes fields.description by default
  tags: string[];            // array of tag names
  lock: DocumentLockInfo | null;
  reviewNote?: string | null;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  submittedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
}

export interface TeamServerKeyConfig {
  adminMasterKey: string;
  writerInviteKey: string;
  requireReviewForWriters: boolean;
  updatedAt: string;
}

export interface LocalServerConnectionState {
  connectedServerUrl: string | null;
  connectedUsername: string | null;
  connectedDisplayName: string | null;
  connectedRole: UserRole | null;
  lastSyncedAt: string | null;
  syncedPostIds: Record<string, string>;
  syncedPostFingerprints?: Record<string, string>;
}

export interface MediaAssetRecord {
  id: string;
  sha256Hash: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string;
  publicUrl: string;
  uploadedBy: string;
  createdAt: string;
  linkedPosts: {
    postId: string;
    postTitle: string;
    postSlug: string;
    usageContext: string;
  }[];
}

export interface AuditLogRecord {
  id: string;
  username: string;
  action: string;
  details: string;
  createdAt: string;
}

export interface VisitorPreferences {
  darkMode?: boolean;
  readerDirection?: TextDirection;
  readerJustify?: boolean;
  preferredSort?: string;
}

export interface VisitorReadingEntry {
  postId: string;
  viewCount: number;
  totalDwellSeconds: number;
  maxScrollPct: number;
  lastScrollPct?: number;
  isLiked: boolean;
  isReadLater?: boolean;
  readLaterAddedAt?: string | null;
  firstReadAt: string;
  lastReadAt: string;
}

export interface ReaderNoteRecord {
  id: string;
  cookieHash: string;
  userId?: string | null;
  postId: string;
  postTitle?: string;
  selectedText: string;
  noteText: string;
  color: 'amber' | 'terracotta' | 'sage' | 'indigo';
  createdAt: string;
  updatedAt: string;
}

export interface VisitorProfile {
  cookieHash: string;
  consentAccepted: boolean;
  consentAcceptedAt: string | null;
  preferences: VisitorPreferences;
  tagAffinity: Record<string, number>;
  readingHistory: VisitorReadingEntry[];
  likedPostIds: string[];
  readLaterPostIds: string[];
  postLikeCounts: Record<string, number>;
  notes: ReaderNoteRecord[];
  linkedUserId?: string | null;
  linkedUsername?: string | null;
  linkedDisplayName?: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
}

export interface VisitorTelemetryEventInput {
  category: 'FEATURE_USE' | 'GRAPH_INTERACTION' | 'POST_ENGAGEMENT';
  action: string;
  targetId?: string;
  metadata?: Record<string, string | number | boolean | null>;
}

export interface RecommendedPostItem {
  post: PostRecord;
  affinityScore: number;
  reasons: string[];
  matchedTags: string[];
  isUnread: boolean;
  isLiked: boolean;
  maxScrollPct: number;
}

export interface AdminCookieAnalyticsData {
  summary: {
    totalVisitors: number;
    consentedVisitors: number;
    totalPostViews: number;
    totalLikes: number;
    avgDwellSeconds: number;
    totalGraphInteractions: number;
    totalFeatureEvents: number;
  };
  featureUsage: {
    action: string;
    label: string;
    count: number;
    uniqueVisitors: number;
  }[];
  graphAnalytics: {
    action: string;
    label: string;
    count: number;
    uniqueVisitors: number;
  }[];
  topPosts: {
    postId: string;
    title: string;
    type: string;
    uniqueReaders: number;
    totalViews: number;
    likesCount: number;
    avgDwellSeconds: number;
    avgScrollPct: number;
  }[];
  recentVisitors: {
    cookieHash: string;
    consentAccepted: boolean;
    consentAcceptedAt: string | null;
    preferences: VisitorPreferences;
    topTags: { tag: string; score: number }[];
    readCount: number;
    likedCount: number;
    totalDwellSeconds: number;
    eventCount: number;
    lastSeenAt: string;
  }[];
  recentEvents: {
    id: string;
    cookieHash: string;
    category: string;
    action: string;
    targetId: string | null;
    metadata: Record<string, unknown>;
    createdAt: string;
  }[];
}

