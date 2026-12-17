import React, { useCallback, useState, useEffect, useMemo, useRef } from 'react';
import {
  Shield,
  UserPlus,
  KeyRound,
  Plus,
  Trash2,
  Sliders,
  Tag as TagIcon,
  Server,
  CheckCircle2,
  Lock,
  ArrowLeft,
  BarChart3,
  Cookie,
  Heart,
  Network,
  Clock,
  RefreshCw,
  FileCheck,
  XCircle,
  Eye,
  Copy,
  Check,
  Upload,
} from 'lucide-react';
import type {
  AdminCookieAnalyticsData,
  AuditLogRecord,
  FieldDefinition,
  FieldValueType,
  PostRecord,
  TagRecord,
  TeamServerKeyConfig,
  UserRecord,
  UserRole,
} from '../types/folio';
import {
  apiFetch,
  formatDateShort,
  setAuthToken,
  VISITOR_COOKIE_NAME,
  writeBrowserCookie,
} from '../lib/utils';
import { t, toPersianDigits } from '../lib/i18n';
import { fetchPostDetail, fetchPostsPage } from '../lib/postsApi';
import { PaginationControls, usePagination } from './Pagination';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';
import { Label } from './ui/label';
import { Switch } from './ui/switch';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select';

// ============================================================================
// 1. AUTHENTICATION PAGE (/auth)
// ============================================================================
interface AuthLoginViewProps {
  onLoginSuccess: (user: UserRecord) => void;
  onOpenTeamSyncModal?: () => void;
}

export const AuthLoginView: React.FC<AuthLoginViewProps> = ({
  onLoginSuccess,
  onOpenTeamSyncModal,
}) => {
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('admin123');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [availablePresets, setAvailablePresets] = useState<
    Array<{ username: string; role: 'ADMIN' | 'EDITOR'; displayName: string; passwordHint: string }>
  >([
    {
      username: 'admin',
      role: 'ADMIN',
      displayName: `${t('app.role.admin')} (@admin)`,
      passwordHint: 'admin123',
    },
  ]);

  useEffect(() => {
    let cancelled = false;
    apiFetch('/api/auth/presets')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.presets && Array.isArray(data.presets) && data.presets.length > 0) {
          setAvailablePresets(data.presets);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || t('app.auth.error_login'));
        return;
      }
      if (data.token) {
        setAuthToken(data.token);
      }
      if (data.mergedCookieHash) {
        writeBrowserCookie(VISITOR_COOKIE_NAME, data.mergedCookieHash);
        try {
          localStorage.setItem(VISITOR_COOKIE_NAME, data.mergedCookieHash);
        } catch {
          // ignore
        }
      }
      onLoginSuccess(data.user);
    } catch {
      setError(t('app.auth.error_server'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[82vh] flex items-center justify-center px-6 py-12 font-sans-ui">
      <div
        className="w-full max-w-md rounded-2xl border border-border bg-card p-8 shadow-sm space-y-6"
        dir="rtl"
      >
        <div className="space-y-1.5 border-b border-border pb-4">
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--primary)] dark:text-[var(--primary)]">
            <Lock className="w-3.5 h-3.5" />
            <span>{t('auth.page.eyebrow')}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-serif-display font-extrabold text-foreground">
            {t('auth.page.title')}
          </h1>
          <p className="text-xs text-muted-foreground">
            {t('auth.page.subtitle')}
          </p>
        </div>

        {/* One-Click Seeded Credential Presets */}
        {availablePresets.length > 0 && (
          <div className="p-3.5 rounded-xl border border-border bg-surface/60 space-y-2">
            <div className="text-[11px] font-medium text-muted-foreground">
              {t('auth.page.presets_label')}
            </div>
            <div
              className={`grid ${
                availablePresets.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
              } gap-2`}
            >
              {availablePresets.map((preset) => (
                <button
                  key={preset.username}
                  type="button"
                  onClick={() => {
                    setUsername(preset.username);
                    setPassword(preset.passwordHint);
                  }}
                  className="px-2.5 py-2 rounded-lg border border-border bg-card hover:border-[var(--primary)] dark:hover:border-[var(--primary)] text-right transition-colors cursor-pointer"
                >
                  <div className="text-xs font-semibold text-foreground">
                    {preset.displayName}
                  </div>
                  <div className="text-[10px] font-mono text-muted-foreground" dir="ltr">
                    {preset.passwordHint}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="auth-login-username">{t('modal.auth.username')}</Label>
            <Input
              id="auth-login-username"
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              dir="ltr"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="auth-login-password">{t('modal.auth.password')}</Label>
            <Input
              id="auth-login-password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              dir="ltr"
            />
          </div>

          {error && (
            <div className="p-3 rounded-lg border border-destructive/30 bg-destructive/10 text-xs text-destructive dark:text-[var(--error)]">
              {error}
            </div>
          )}

          <Button type="submit" disabled={loading} className="w-full">
            <span>{loading ? t('auth.page.submitting') : t('auth.page.submit_btn')}</span>
            <ArrowLeft className="w-3.5 h-3.5" />
          </Button>
        </form>

        {onOpenTeamSyncModal && (
          <div className="pt-4 border-t border-border space-y-2">
            <div className="text-[11px] text-muted-foreground">
              {t('auth.page.team_sync_hint')}
            </div>
            <Button
              type="button"
              variant="subtlePrimary"
              size="sm"
              onClick={onOpenTeamSyncModal}
              className="w-full"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{t('auth.page.team_sync_btn')}</span>
            </Button>
          </div>
        )}
      </div>
    </div>
  );
};

// ============================================================================
// 2. ADMIN DASHBOARD (/admin/users)
// ============================================================================
interface AdminDashboardProps {
  currentUser: UserRecord;
  fieldDefinitions: FieldDefinition[];
  tags: TagRecord[];
  onRefreshSchema: () => void;
  onOpenEditor?: (postId: string) => void;
  onPreviewPost?: (postId: string) => void;
}

export const AdminDashboardView: React.FC<AdminDashboardProps> = ({
  currentUser,
  fieldDefinitions,
  tags,
  onRefreshSchema,
  onOpenEditor,
}) => {
  const [activeSection, setActiveSection] = useState<
    'moderation' | 'users' | 'fields' | 'analytics' | 'airgap'
  >('moderation');
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [analyticsData, setAnalyticsData] = useState<AdminCookieAnalyticsData | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState<boolean>(false);

  const [teamKeysConfig, setTeamKeysConfig] = useState<TeamServerKeyConfig>({
    adminMasterKey: 'FOLIO-ADMIN-MASTER-2026',
    writerInviteKey: 'FOLIO-WRITER-INVITE-2026',
    requireReviewForWriters: true,
    updatedAt: '',
  });
  const [keysFeedback, setKeysFeedback] = useState<string | null>(null);
  const [keysError, setKeysError] = useState<string | null>(null);
  const [copiedKeyId, setCopiedKeyId] = useState<string | null>(null);
  const [queueFilter, setQueueFilter] = useState<'PENDING_REVIEW' | 'REJECTED' | 'RELEASED'>(
    'PENDING_REVIEW'
  );
  const [reviewNotesDraft, setReviewNotesDraft] = useState<Record<string, string>>({});
  const [expandedPostPreviewId, setExpandedPostPreviewId] = useState<string | null>(null);
  const [reviewingPostId, setReviewingPostId] = useState<string | null>(null);
  const [moderationPosts, setModerationPosts] = useState<PostRecord[]>([]);
  const [moderationPage, setModerationPage] = useState(1);
  const [moderationTotal, setModerationTotal] = useState(0);
  const [moderationTotalPages, setModerationTotalPages] = useState(1);
  const [moderationCounts, setModerationCounts] = useState<Record<string, number>>({});
  const [moderationLoading, setModerationLoading] = useState(true);
  const [moderationReloadToken, setModerationReloadToken] = useState(0);
  const [previewPosts, setPreviewPosts] = useState<Record<string, PostRecord>>({});
  const [previewLoadingId, setPreviewLoadingId] = useState<string | null>(null);
  const moderationRequestRef = useRef(0);

  const [newUsername, setNewUsername] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('EDITOR');
  const [userFeedback, setUserFeedback] = useState<string | null>(null);
  const [userError, setUserError] = useState<string | null>(null);

  const [fieldName, setFieldName] = useState('');
  const [fieldLabel, setFieldLabel] = useState('');
  const [fieldType, setFieldType] = useState<FieldValueType>('STRING');
  const [fieldOptions, setFieldOptions] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);

  const [newTagName, setNewTagName] = useState('');
  const [newTagDescription, setNewTagDescription] = useState('');
  const [editingTagId, setEditingTagId] = useState<string | null>(null);
  const [editingTagDesc, setEditingTagDesc] = useState<string>('');

  const usersPagination = usePagination(users, 20, {
    getItemKey: (user) => user.id,
  });
  const fieldsPagination = usePagination(fieldDefinitions, 20, {
    getItemKey: (field) => field.id,
  });
  const tagsPagination = usePagination(tags, 20, {
    getItemKey: (tagItem) => tagItem.id,
  });
  const topPostsPagination = usePagination(analyticsData?.topPosts || [], 20, {
    getItemKey: (row) => row.postId,
  });

  const moderationListRef = useRef<HTMLDivElement | null>(null);
  const usersTableRef = useRef<HTMLDivElement | null>(null);
  const fieldsTableRef = useRef<HTMLDivElement | null>(null);
  const tagsListRef = useRef<HTMLDivElement | null>(null);
  const analyticsTableRef = useRef<HTMLDivElement | null>(null);

  const fetchUsersAndAudit = async () => {
    const res = await apiFetch('/api/admin/users');
    if (res.ok) {
      const data = await res.json();
      setUsers(data.users || []);
      setAuditLogs(data.auditLogs || []);
    }
  };

  const fetchTeamKeys = async () => {
    const res = await apiFetch('/api/admin/team-keys');
    if (res.ok) {
      const data = await res.json();
      if (data.config) setTeamKeysConfig(data.config);
    }
  };

  const fetchCookieAnalytics = async () => {
    setAnalyticsLoading(true);
    try {
      const res = await apiFetch('/api/admin/analytics');
      if (res.ok) {
        const data = await res.json();
        setAnalyticsData(data);
      }
    } finally {
      setAnalyticsLoading(false);
    }
  };

  const loadModerationQueue = useCallback(async () => {
    const requestId = ++moderationRequestRef.current;
    setModerationLoading(true);
    try {
      const data = await fetchPostsPage({
        page: moderationPage,
        pageSize: 20,
        sort: 'NEWEST',
        status: queueFilter,
        includeCounts: true,
      });
      if (moderationRequestRef.current !== requestId) return;
      const totalPages = Math.max(1, data.pagination.totalPages);
      if (moderationPage > totalPages) {
        setModerationPage(totalPages);
        return;
      }
      setModerationPosts(data.posts);
      setModerationTotal(data.pagination.total);
      setModerationTotalPages(totalPages);
      if (data.counts) setModerationCounts(data.counts);
    } catch {
      if (moderationRequestRef.current === requestId) {
        setModerationPosts([]);
        setModerationTotal(0);
        setModerationTotalPages(1);
      }
    } finally {
      if (moderationRequestRef.current === requestId) {
        setModerationLoading(false);
      }
    }
  }, [moderationPage, queueFilter, moderationReloadToken]);

  useEffect(() => {
    void loadModerationQueue();
  }, [loadModerationQueue]);

  useEffect(() => {
    fetchUsersAndAudit();
    fetchTeamKeys();
    fetchCookieAnalytics();
  }, []);

  const handleSaveTeamKeys = async (e: React.FormEvent) => {
    e.preventDefault();
    setKeysFeedback(null);
    setKeysError(null);
    const res = await apiFetch('/api/admin/team-keys', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(teamKeysConfig),
    });
    const data = await res.json();
    if (!res.ok) {
      setKeysError(data.error || t('admin.keys.save_error'));
      return;
    }
    if (data.config) setTeamKeysConfig(data.config);
    setKeysFeedback(t('admin.keys.save_success'));
    fetchUsersAndAudit();
  };

  const handleRotateKey = (target: 'admin' | 'writer') => {
    const randomSuffix = Math.random().toString(36).substring(2, 8).toUpperCase();
    if (target === 'admin') {
      setTeamKeysConfig((prev) => ({
        ...prev,
        adminMasterKey: `FOLIO-ADMIN-${randomSuffix}`,
      }));
    } else {
      setTeamKeysConfig((prev) => ({
        ...prev,
        writerInviteKey: `FOLIO-WRITER-${randomSuffix}`,
      }));
    }
  };

  const handleCopyKey = (value: string, id: string) => {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedKeyId(id);
    setTimeout(() => setCopiedKeyId(null), 2000);
  };

  const handleReviewPost = async (postId: string, decision: 'APPROVE' | 'REJECT') => {
    setReviewingPostId(postId);
    try {
      const note = reviewNotesDraft[postId] || '';
      const res = await apiFetch(`/api/admin/posts/${postId}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision,
          reviewNote: note,
        }),
      });
      if (res.ok) {
        setPreviewPosts((previous) => {
          const { [postId]: _removed, ...rest } = previous;
          return rest;
        });
        setModerationReloadToken((value) => value + 1);
        fetchUsersAndAudit();
        fetchCookieAnalytics();
      }
    } finally {
      setReviewingPostId(null);
    }
  };

  const togglePostPreview = async (postId: string) => {
    const opening = expandedPostPreviewId !== postId;
    setExpandedPostPreviewId(opening ? postId : null);
    if (!opening || previewPosts[postId] || previewLoadingId === postId) return;
    setPreviewLoadingId(postId);
    try {
      const fullPost = await fetchPostDetail(postId);
      if (!fullPost) return;
      setPreviewPosts((previous) => ({ ...previous, [postId]: fullPost }));
    } catch {
      // Keep the summary view; the editor remains available from the actions.
    } finally {
      setPreviewLoadingId((current) => (current === postId ? null : current));
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserError(null);
    setUserFeedback(null);

    const res = await apiFetch('/api/admin/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: newUsername.trim(),
        displayName: newDisplayName.trim(),
        password: newPassword,
        role: newRole,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setUserError(data.error || t('admin.users.create_error'));
      return;
    }
    setNewUsername('');
    setNewDisplayName('');
    setNewPassword('');
    setUserFeedback(
      t('admin.users.create_success', {
        username: data.user.username,
      })
    );
    fetchUsersAndAudit();
  };

  const handleToggleUserRole = async (u: UserRecord) => {
    const nextRole: UserRole = u.role === 'ADMIN' ? 'EDITOR' : 'ADMIN';
    await apiFetch(`/api/admin/users/${u.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: nextRole }),
    });
    fetchUsersAndAudit();
  };

  const handleToggleUserActive = async (u: UserRecord) => {
    await apiFetch(`/api/admin/users/${u.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActive: !u.isActive }),
    });
    fetchUsersAndAudit();
  };

  const handleCreateField = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldError(null);
    const cleanKey =
      fieldName.trim() ||
      fieldLabel
        .trim()
        .replace(/[^a-zA-Z0-9]+(.)/g, (_, chr) => chr.toUpperCase())
        .replace(/^[^a-zA-Z]+/, '')
        .replace(/^./, (c) => c.toLowerCase());

    const optionsArr =
      fieldType === 'KEYWORD' && fieldOptions.trim()
        ? fieldOptions
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;

    const res = await apiFetch('/api/admin/fields', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: cleanKey,
        label: fieldLabel.trim(),
        type: fieldType,
        options: optionsArr,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFieldError(data.error || t('admin.fields.create_error'));
      return;
    }
    setFieldName('');
    setFieldLabel('');
    setFieldOptions('');
    onRefreshSchema();
    fetchUsersAndAudit();
  };

  const handleDeleteField = async (id: string) => {
    await apiFetch(`/api/admin/fields/${id}`, { method: 'DELETE' });
    onRefreshSchema();
  };

  const handleCreateTag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTagName.trim()) return;
    await apiFetch('/api/admin/tags', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: newTagName.trim(),
        description: newTagDescription.trim(),
      }),
    });
    setNewTagName('');
    setNewTagDescription('');
    onRefreshSchema();
  };

  const handleSaveTagDescription = async (tagId: string) => {
    await apiFetch(`/api/admin/tags/${tagId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        description: editingTagDesc.trim(),
      }),
    });
    setEditingTagId(null);
    setEditingTagDesc('');
    onRefreshSchema();
  };

  const handleDeleteTag = async (id: string) => {
    await apiFetch(`/api/admin/tags/${id}`, { method: 'DELETE' });
    onRefreshSchema();
  };

  return (
    <div className="max-w-7xl mx-auto px-6 py-8 font-sans-ui space-y-8" dir="rtl">
      {/* Header & Section Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--outline-variant)] dark:border-[var(--outline-variant)] pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-serif-display font-extrabold text-[var(--foreground)] dark:text-[var(--surface-container-low)]">
            {t('admin.header.title')}
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            {t('admin.header.logged_in_as', { username: currentUser.username })}
          </p>
        </div>

        <Tabs
          value={activeSection}
          onValueChange={(val) => {
            const next = val as 'moderation' | 'users' | 'fields' | 'analytics' | 'airgap';
            setActiveSection(next);
            if (next === 'analytics') {
              fetchCookieAnalytics();
            }
          }}
        >
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="moderation">
              <FileCheck className="w-3.5 h-3.5" />
              <span>
                {t('admin.tab.moderation', {
                  count: toPersianDigits(moderationCounts.PENDING_REVIEW || 0),
                })}
              </span>
            </TabsTrigger>
            <TabsTrigger value="users">
              <Shield className="w-3.5 h-3.5" />
              <span>
                {t('admin.tab.users', { count: toPersianDigits(users.length) })}
              </span>
            </TabsTrigger>
            <TabsTrigger value="fields">
              <Sliders className="w-3.5 h-3.5" />
              <span>
                {t('admin.tab.fields', { count: toPersianDigits(fieldDefinitions.length) })}
              </span>
            </TabsTrigger>
            <TabsTrigger value="analytics">
              <BarChart3 className="w-3.5 h-3.5" />
              <span>
                {t('admin.tab.analytics', {
                  count: toPersianDigits(analyticsData?.summary.totalVisitors || 0),
                })}
              </span>
            </TabsTrigger>
            <TabsTrigger value="airgap">
              <Server className="w-3.5 h-3.5" />
              <span>{t('admin.tab.architecture')}</span>
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {/* SECTION 0: POST MODERATION QUEUE & DUAL-KEY TEAM SERVER GOVERNANCE */}
      {activeSection === 'moderation' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-4 space-y-6">
            <form
              onSubmit={handleSaveTeamKeys}
              className="p-5 rounded-xl border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-low)]/70 dark:bg-[var(--surface-container-low)] space-y-4"
            >
              <div className="flex items-center gap-2 border-b border-[var(--outline-variant)] dark:border-[var(--outline-variant)] pb-3">
                <KeyRound className="w-4 h-4 text-[var(--primary)] dark:text-[var(--primary)]" />
                <h2 className="text-sm font-semibold">{t('admin.keys.title')}</h2>
              </div>

              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                {t('admin.keys.subtitle')}
              </p>

              {/* Writer Invite Key */}
              <div className="space-y-1.5 p-3.5 rounded-lg border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] dark:bg-[var(--surface-container-lowest)]">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-[var(--foreground)] dark:text-[var(--surface-container-low)]">
                    {t('admin.keys.writer_label')}
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleCopyKey(teamKeysConfig.writerInviteKey, 'writer')}
                      className="text-[11px] text-[var(--primary)] dark:text-[var(--primary)] inline-flex items-center gap-1 hover:underline"
                    >
                      {copiedKeyId === 'writer' ? (
                        <>
                          <Check className="w-3 h-3" />
                          <span>{t('common.copied')}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>{t('admin.keys.copy')}</span>
                        </>
                      )}
                    </button>
                    <span className="text-[var(--outline-variant)]">•</span>
                    <button
                      type="button"
                      onClick={() => handleRotateKey('writer')}
                      className="text-[11px] text-[var(--text-muted)] hover:text-[var(--foreground)]"
                    >
                      {t('admin.keys.rotate')}
                    </button>
                  </div>
                </div>
                <Input
                  type="text"
                  required
                  value={teamKeysConfig.writerInviteKey}
                  onChange={(e) =>
                    setTeamKeysConfig((prev) => ({ ...prev, writerInviteKey: e.target.value }))
                  }
                  className="h-8 text-xs font-mono"
                  dir="ltr"
                />
                <div className="text-[11px] text-muted-foreground">
                  {t('admin.keys.writer_hint')}
                </div>
              </div>

              {/* Admin Master Key */}
              <div className="space-y-1.5 p-3.5 rounded-lg border border-border bg-card">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-[var(--primary)] dark:text-[var(--primary)]">
                    {t('admin.keys.admin_label')}
                  </Label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleCopyKey(teamKeysConfig.adminMasterKey, 'admin')}
                      className="text-[11px] text-[var(--primary)] dark:text-[var(--primary)] inline-flex items-center gap-1 hover:underline cursor-pointer"
                    >
                      {copiedKeyId === 'admin' ? (
                        <>
                          <Check className="w-3 h-3" />
                          <span>{t('common.copied')}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>{t('admin.keys.copy')}</span>
                        </>
                      )}
                    </button>
                    <span className="text-border">•</span>
                    <button
                      type="button"
                      onClick={() => handleRotateKey('admin')}
                      className="text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      {t('admin.keys.rotate')}
                    </button>
                  </div>
                </div>
                <Input
                  type="text"
                  required
                  value={teamKeysConfig.adminMasterKey}
                  onChange={(e) =>
                    setTeamKeysConfig((prev) => ({ ...prev, adminMasterKey: e.target.value }))
                  }
                  className="h-8 text-xs font-mono"
                  dir="ltr"
                />
                <div className="text-[11px] text-muted-foreground">
                  {t('admin.keys.admin_hint')}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 p-3 rounded-lg border border-border bg-card text-xs">
                <Label
                  htmlFor="admin-require-review-switch"
                  className="text-xs leading-relaxed cursor-pointer"
                >
                  {t('admin.keys.require_review_toggle')}
                </Label>
                <Switch
                  id="admin-require-review-switch"
                  checked={teamKeysConfig.requireReviewForWriters}
                  onCheckedChange={(checked) =>
                    setTeamKeysConfig((prev) => ({
                      ...prev,
                      requireReviewForWriters: checked,
                    }))
                  }
                />
              </div>

              {keysFeedback && (
                <div className="p-2.5 rounded-lg border border-emerald-600/40 bg-emerald-500/10 text-xs text-emerald-800 dark:text-emerald-300">
                  {keysFeedback}
                </div>
              )}

              {keysError && (
                <div className="p-2.5 rounded-lg border border-destructive/40 bg-destructive/10 text-xs text-destructive dark:text-[var(--error)]">
                  {keysError}
                </div>
              )}

              <Button type="submit" size="sm" className="w-full">
                {t('admin.keys.save_btn')}
              </Button>
            </form>
          </div>

          {/* Right 8 Cols: Editorial Moderation & Approval Queue */}
          <div className="lg:col-span-8 space-y-5">
            <div className="p-4 rounded-xl border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-low)]/70 dark:bg-[var(--surface-container-low)] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-[var(--foreground)] dark:text-[var(--surface-container-low)]">
                  {t('admin.moderation.title')}
                </h2>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  {t('admin.moderation.subtitle')}
                </p>
              </div>

              <Tabs
                value={queueFilter}
                onValueChange={(val) => {
                  setQueueFilter(val as 'PENDING_REVIEW' | 'REJECTED' | 'RELEASED');
                  setModerationPage(1);
                }}
              >
                <TabsList>
                  <TabsTrigger value="PENDING_REVIEW">
                    {t('admin.moderation.tab_pending', {
                      count: toPersianDigits(moderationCounts.PENDING_REVIEW || 0),
                    })}
                  </TabsTrigger>
                  <TabsTrigger value="REJECTED">
                    {t('admin.moderation.tab_rejected', {
                      count: toPersianDigits(moderationCounts.REJECTED || 0),
                    })}
                  </TabsTrigger>
                  <TabsTrigger value="RELEASED">
                    {t('admin.moderation.tab_released', {
                      count: toPersianDigits(moderationCounts.RELEASED || 0),
                    })}
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            </div>

            {moderationLoading && moderationPosts.length === 0 ? (
              <div className="p-10 rounded-xl border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] dark:bg-[var(--surface-container-lowest)] text-center text-xs text-[var(--text-muted)]">
                {t('common.loading')}
              </div>
            ) : moderationPosts.length === 0 ? (
              <div className="p-10 rounded-xl border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] dark:bg-[var(--surface-container-lowest)] text-center space-y-2">
                <div className="text-sm font-serif-display font-semibold text-[var(--foreground)] dark:text-[var(--surface-container-low)]">
                  {t('admin.moderation.empty_title')}
                </div>
                <p className="text-xs text-[var(--text-muted)]">
                  {t('admin.moderation.empty_desc')}
                </p>
              </div>
            ) : (
              <div ref={moderationListRef} className="space-y-4">
                {moderationPosts
                  .map((post) => {
                    const isExpanded = expandedPostPreviewId === post.id;
                    const isBusy = reviewingPostId === post.id;
                    const noteValue =
                      reviewNotesDraft[post.id] !== undefined
                        ? reviewNotesDraft[post.id]
                        : post.reviewNote || '';
                    const previewPost = previewPosts[post.id];

                    return (
                      <div
                        key={post.id}
                        className="rounded-xl border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] dark:bg-[var(--surface-container-lowest)] p-5 space-y-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                              <span>
                                <strong className="text-[var(--foreground)] dark:text-[var(--surface-container-low)]">
                                  {post.authorName}
                                </strong>{' '}
                                (@{post.authorUsername})
                              </span>
                              <span>•</span>
                              <span className="">
                                {formatDateShort(post.updatedAt)}
                              </span>
                            </div>
                            <h3 className="text-lg font-serif-display font-bold text-[var(--foreground)] dark:text-[var(--surface-container-low)]">
                              {post.title}
                            </h3>
                            {post.fields.subtitle && (
                              <p className="text-xs text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">
                                {String(post.fields.subtitle)}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              onClick={() => void togglePostPreview(post.id)}
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>
                                {isExpanded
                                  ? t('admin.moderation.hide_preview')
                                  : t('admin.moderation.show_preview')}
                              </span>
                            </Button>
                            {onOpenEditor && (
                              <Button
                                type="button"
                                variant="subtlePrimary"
                                size="xs"
                                onClick={() => onOpenEditor(post.id)}
                              >
                                {t('reader.edit_in_studio')}
                              </Button>
                            )}
                          </div>
                        </div>

                        <p className="text-xs text-[var(--on-surface-variant)] dark:text-[var(--outline-variant)] leading-relaxed bg-[var(--surface-container-low)]/60 dark:bg-[var(--surface-container-low)] p-3 rounded-lg border border-[var(--outline-variant)] dark:border-[var(--outline-variant)]">
                          <strong>{t('posts.card.abstract_label')}</strong>{' '}
                          {String(
                            post.fields.abstract ||
                              post.fields.description ||
                              '—'
                          )}
                        </p>

                        {isExpanded && (
                          <div className="p-4 rounded-lg border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-low)]/40 dark:bg-[var(--surface-container-low)] space-y-2.5 max-h-64 overflow-y-auto text-xs leading-relaxed">
                            {previewLoadingId === post.id ? (
                              <div className="text-[11px] text-[var(--text-muted)]">
                                {t('common.loading')}
                              </div>
                            ) : previewPost ? (
                              <>
                                <div className="text-[11px] font-semibold text-[var(--primary)] dark:text-[var(--primary)] border-b border-[var(--outline-variant)] dark:border-[var(--outline-variant)] pb-1.5">
                                  {t('teamsync.blocks_count', {
                                    count: toPersianDigits(
                                      previewPost.contentBlocks?.length || 0
                                    ),
                                  })}
                                </div>
                                {(previewPost.contentBlocks || []).map((blk) => (
                                  <div key={blk.id} className="text-[var(--foreground)] dark:text-[var(--surface-container-low)]">
                                    {blk.type.startsWith('h') ? (
                                      <strong className="block font-serif-display text-sm mt-2">
                                        {blk.content}
                                      </strong>
                                    ) : (
                                      <p>{blk.content}</p>
                                    )}
                                  </div>
                                ))}
                              </>
                            ) : null}
                          </div>
                        )}

                        <div className="pt-3 border-t border-border space-y-3">
                          <div className="space-y-1">
                            <Label className="text-[11px] text-muted-foreground">
                              {t('admin.moderation.note_label')}
                            </Label>
                            <Input
                              type="text"
                              value={noteValue}
                              onChange={(e) =>
                                setReviewNotesDraft((prev) => ({
                                  ...prev,
                                  [post.id]: e.target.value,
                                }))
                              }
                              placeholder={t('admin.moderation.note_placeholder')}
                              className="h-8 text-xs"
                            />
                          </div>

                          <div className="flex flex-wrap items-center justify-end gap-2.5">
                            <Button
                              type="button"
                              variant="destructiveOutline"
                              size="sm"
                              disabled={isBusy}
                              onClick={() => handleReviewPost(post.id, 'REJECT')}
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>{t('admin.moderation.reject_btn')}</span>
                            </Button>

                            <Button
                              type="button"
                              size="sm"
                              disabled={isBusy}
                              onClick={() => handleReviewPost(post.id, 'APPROVE')}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{t('admin.moderation.approve_btn')}</span>
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                <PaginationControls
                  page={moderationPage}
                  totalPages={moderationTotalPages}
                  onChange={setModerationPage}
                  rangeStart={
                    moderationTotal === 0 ? 0 : (moderationPage - 1) * 20 + 1
                  }
                  rangeEnd={Math.min(moderationPage * 20, moderationTotal)}
                  totalItems={moderationTotal}
                  showSummary
                  scrollTargetRef={moderationListRef}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 1: USER MANAGEMENT & AUDIT LOGS */}
      {activeSection === 'users' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-4">
            <form
              onSubmit={handleCreateUser}
              className="p-5 rounded-xl border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-low)]/70 dark:bg-[var(--surface-container-low)] space-y-4"
            >
              <div className="flex items-center gap-2 border-b border-[var(--outline-variant)] dark:border-[var(--outline-variant)] pb-3">
                <UserPlus className="w-4 h-4 text-[var(--primary)] dark:text-[var(--primary)]" />
                <h2 className="text-sm font-semibold">{t('admin.users.create_title')}</h2>
              </div>

              <div className="space-y-1">
                <Label>{t('modal.auth.username')}</Label>
                <Input
                  type="text"
                  required
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="s_kiani"
                  className="h-8 text-xs"
                  dir="ltr"
                />
              </div>

              <div className="space-y-1">
                <Label>{t('modal.auth.display_name')}</Label>
                <Input
                  type="text"
                  required
                  value={newDisplayName}
                  onChange={(e) => setNewDisplayName(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label>{t('modal.auth.password')}</Label>
                <Input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="h-8 text-xs"
                  dir="ltr"
                />
              </div>

              <div className="space-y-1">
                <Label>{t('admin.users.role_label')}</Label>
                <Select
                  value={newRole}
                  onValueChange={(val) => setNewRole(val as UserRole)}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="EDITOR">{t('app.role.editor')}</SelectItem>
                    <SelectItem value="ADMIN">{t('app.role.admin')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {userFeedback && (
                <div className="p-2.5 rounded-lg border border-emerald-600/40 bg-emerald-500/10 text-xs text-emerald-800 dark:text-emerald-300">
                  {userFeedback}
                </div>
              )}

              {userError && (
                <div className="p-2.5 rounded-lg border border-destructive/40 bg-destructive/10 text-xs text-destructive dark:text-[var(--error)]">
                  {userError}
                </div>
              )}

              <Button type="submit" size="sm" className="w-full">
                {t('admin.users.create_btn')}
              </Button>
            </form>
          </div>

          <div className="lg:col-span-8 space-y-6">
            <div
              ref={usersTableRef}
              className="rounded-xl border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] dark:bg-[var(--surface-container-lowest)] overflow-hidden"
            >
              <div className="px-4 py-3 border-b border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-low)] dark:bg-[var(--surface-container-low)] flex items-center justify-between">
                <span className="text-xs font-semibold">{t('admin.users.list_title')}</span>
              </div>
              <table className="w-full text-right border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--outline-variant)] dark:border-[var(--outline-variant)] text-[var(--text-muted)]">
                    <th className="py-2.5 px-4">{t('modal.auth.username')}</th>
                    <th className="py-2.5 px-4">{t('modal.auth.display_name')}</th>
                    <th className="py-2.5 px-4">{t('admin.users.role_label')}</th>
                    <th className="py-2.5 px-4">{t('admin.users.status_label')}</th>
                    <th className="py-2.5 px-4 text-left">{t('admin.users.actions_label')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--outline-variant)] dark:divide-[var(--outline-variant)]">
                  {usersPagination.visibleItems.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-[var(--text-muted)]">
                        {t('admin.users.empty')}
                      </td>
                    </tr>
                  ) : (
                    usersPagination.visibleItems.map((u) => (
                    <tr key={u.id} className="hover:bg-[var(--surface-container-low)]/50 dark:hover:bg-[var(--surface-container-low)]/50">
                      <td className="py-2.5 px-4  font-medium" dir="ltr">
                        @{u.username}
                      </td>
                      <td className="py-2.5 px-4">{u.displayName}</td>
                      <td className="py-2.5 px-4">
                        <span
                          className={
                            u.role === 'ADMIN'
                              ? 'text-[var(--primary)] dark:text-[var(--primary)] font-semibold'
                              : 'text-[var(--foreground)] dark:text-[var(--surface-container-low)]'
                          }
                        >
                          {u.role === 'ADMIN' ? t('app.role.admin') : t('app.role.editor')}
                        </span>
                      </td>
                      <td className="py-2.5 px-4">
                        {u.isActive ? (
                          <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                            {t('admin.users.active')}
                          </span>
                        ) : (
                          <span className="text-red-600">{t('admin.users.suspended')}</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-left space-x-2 space-x-reverse">
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => handleToggleUserRole(u)}
                        >
                          {u.role === 'ADMIN'
                            ? t('admin.users.switch_to_editor')
                            : t('admin.users.switch_to_admin')}
                        </Button>
                        {u.username !== 'admin' && (
                          <Button
                            type="button"
                            variant="destructiveOutline"
                            size="xs"
                            onClick={() => handleToggleUserActive(u)}
                          >
                            {u.isActive
                              ? t('admin.users.suspend_btn')
                              : t('admin.users.activate_btn')}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
                </tbody>
              </table>
              <div className="px-4 py-3 border-t border-[var(--outline-variant)] dark:border-[var(--outline-variant)]">
                <PaginationControls
                  page={usersPagination.page}
                  totalPages={usersPagination.totalPages}
                  onChange={usersPagination.setPage}
                  rangeStart={usersPagination.rangeStart}
                  rangeEnd={usersPagination.rangeEnd}
                  totalItems={usersPagination.totalItems}
                  showSummary
                  size="sm"
                  scrollTargetRef={usersTableRef}
                />
              </div>
            </div>

            {/* Audit Log */}
            <div className="rounded-xl border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] dark:bg-[var(--surface-container-lowest)] overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-low)] dark:bg-[var(--surface-container-low)] flex items-center justify-between">
                <span className="text-xs font-semibold">{t('admin.audit.title')}</span>
                <KeyRound className="w-3.5 h-3.5 text-[var(--text-muted)]" />
              </div>
              <div className="max-h-56 overflow-y-auto divide-y divide-[var(--outline-variant)] dark:divide-[var(--outline-variant)] text-xs">
                {auditLogs.map((log) => (
                  <div key={log.id} className="px-4 py-2 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-2 truncate">
                      <span className=" font-semibold text-[var(--primary)] dark:text-[var(--primary)]">
                        {log.action}
                      </span>
                      <span className="text-[var(--text-muted)]" dir="ltr">
                        @{log.username}
                      </span>
                      <span className="text-[var(--on-surface-variant)] dark:text-[var(--outline-variant)] truncate">
                        — {log.details}
                      </span>
                    </div>
                    <span className="text-[11px]  text-[var(--text-muted)] shrink-0">
                      {formatDateShort(log.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: DYNAMIC FIELDS SCHEMA BUILDER & TAG MANAGEMENT */}
      {activeSection === 'fields' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-5 space-y-6">
            <form
              onSubmit={handleCreateField}
              className="p-5 rounded-xl border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-low)]/70 dark:bg-[var(--surface-container-low)] space-y-4"
            >
              <div className="border-b border-[var(--outline-variant)] dark:border-[var(--outline-variant)] pb-3">
                <h2 className="text-sm font-semibold">{t('admin.fields.create_title')}</h2>
                <p className="text-xs text-[var(--text-muted)] mt-1">{t('admin.fields.create_desc')}</p>
              </div>

              <div className="space-y-1">
                <Label>{t('admin.fields.label_input')}</Label>
                <Input
                  type="text"
                  required
                  value={fieldLabel}
                  onChange={(e) => setFieldLabel(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label>{t('admin.fields.key_input')}</Label>
                <Input
                  type="text"
                  value={fieldName}
                  onChange={(e) => setFieldName(e.target.value)}
                  placeholder="historicalCentury"
                  className="h-8 text-xs font-mono"
                  dir="ltr"
                />
              </div>

              <div className="space-y-1">
                <Label>{t('admin.fields.type_input')}</Label>
                <Select
                  value={fieldType}
                  onValueChange={(val) => setFieldType(val as FieldValueType)}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="STRING">STRING</SelectItem>
                    <SelectItem value="NUMBER">NUMBER</SelectItem>
                    <SelectItem value="DATE">DATE</SelectItem>
                    <SelectItem value="KEYWORD">KEYWORD</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {fieldType === 'KEYWORD' && (
                <div className="space-y-1">
                  <Label>{t('admin.fields.options_input')}</Label>
                  <Input
                    type="text"
                    value={fieldOptions}
                    onChange={(e) => setFieldOptions(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
              )}

              {fieldError && (
                <div className="p-2.5 rounded-lg border border-destructive/40 bg-destructive/10 text-xs text-destructive dark:text-[var(--error)]">
                  {fieldError}
                </div>
              )}

              <Button type="submit" size="sm" className="w-full">
                <Plus className="w-3.5 h-3.5" />
                <span>{t('admin.fields.add_btn')}</span>
              </Button>
            </form>

            {/* Define Tag Form */}
            <form
              onSubmit={handleCreateTag}
              className="p-5 rounded-xl border border-border bg-surface/60 space-y-3"
            >
              <div className="flex items-center gap-2">
                <TagIcon className="w-4 h-4 text-[var(--primary)] dark:text-[var(--primary)]" />
                <h2 className="text-sm font-semibold">{t('admin.tags.create_title')}</h2>
              </div>
              <div className="space-y-2.5">
                <Input
                  type="text"
                  value={newTagName}
                  onChange={(e) => setNewTagName(e.target.value)}
                  placeholder={t('admin.tags.name_placeholder')}
                  className="h-8 text-xs"
                />
                <Textarea
                  rows={2}
                  value={newTagDescription}
                  onChange={(e) => setNewTagDescription(e.target.value)}
                  placeholder={t('admin.tags.desc_placeholder')}
                  className="text-xs leading-relaxed min-h-[60px]"
                />
                <Button type="submit" size="sm" className="w-full">
                  {t('admin.tags.add_btn')}
                </Button>
              </div>
            </form>
          </div>

          <div className="lg:col-span-7 space-y-6">
            <div
              ref={fieldsTableRef}
              className="rounded-xl border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] dark:bg-[var(--surface-container-lowest)] overflow-hidden"
            >
              <div className="px-4 py-3 border-b border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-low)] dark:bg-[var(--surface-container-low)] flex items-center justify-between">
                <span className="text-xs font-semibold">{t('admin.fields.active_title')}</span>
              </div>
              <table className="w-full text-right border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--outline-variant)] dark:border-[var(--outline-variant)] text-[var(--text-muted)]">
                    <th className="py-2.5 px-4">{t('admin.fields.label_input')}</th>
                    <th className="py-2.5 px-4">{t('admin.fields.key_input')}</th>
                    <th className="py-2.5 px-4">{t('admin.fields.type_input')}</th>
                    <th className="py-2.5 px-4 text-left">{t('admin.users.actions_label')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--outline-variant)] dark:divide-[var(--outline-variant)]">
                  {fieldsPagination.visibleItems.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-[var(--text-muted)]">
                        {t('admin.fields.empty')}
                      </td>
                    </tr>
                  ) : (
                    fieldsPagination.visibleItems.map((f) => (
                    <tr key={f.id}>
                      <td className="py-2.5 px-4 font-medium">{f.label}</td>
                      <td className="py-2.5 px-4  text-[var(--text-muted)]" dir="ltr">
                        {f.name}
                      </td>
                      <td className="py-2.5 px-4 ">{f.type}</td>
                      <td className="py-2.5 px-4 text-left">
                        {!f.isDefault && (
                          <button
                            type="button"
                            onClick={() => handleDeleteField(f.id)}
                            className="p-1 text-[var(--text-muted)] hover:text-red-600"
                            title={t('common.delete')}
                          >
                            <Trash2 className="w-3.5 h-3.5 inline" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
                </tbody>
              </table>
              <div className="px-4 py-3 border-t border-[var(--outline-variant)] dark:border-[var(--outline-variant)]">
                <PaginationControls
                  page={fieldsPagination.page}
                  totalPages={fieldsPagination.totalPages}
                  onChange={fieldsPagination.setPage}
                  rangeStart={fieldsPagination.rangeStart}
                  rangeEnd={fieldsPagination.rangeEnd}
                  totalItems={fieldsPagination.totalItems}
                  showSummary
                  size="sm"
                  scrollTargetRef={fieldsTableRef}
                />
              </div>
            </div>

            <div
              ref={tagsListRef}
              className="p-5 rounded-xl border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] dark:bg-[var(--surface-container-lowest)] space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">
                  {t('admin.tags.list_title', { count: toPersianDigits(tags.length) })}
                </span>
              </div>
              <div className="space-y-2.5">
                {tagsPagination.visibleItems.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[var(--text-muted)] rounded-xl border border-dashed border-[var(--outline-variant)] dark:border-[var(--outline-variant)]">
                    {t('admin.tags.empty')}
                  </div>
                ) : (
                  tagsPagination.visibleItems.map((tagItem) => {
                  const isEditingThis = editingTagId === tagItem.id;
                  return (
                    <div
                      key={tagItem.id}
                      className="p-3 rounded-xl border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-low)]/70 dark:bg-[var(--surface-container-low)] text-xs space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 font-semibold text-[var(--foreground)] dark:text-[var(--surface-container-low)]">
                          <span>#{tagItem.name}</span>
                          <span className=" text-[11px] font-normal text-[var(--text-muted)]">
                            ({t('common.articles_count', { count: toPersianDigits(tagItem.postCount || 0) })})
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => {
                              if (isEditingThis) {
                                setEditingTagId(null);
                              } else {
                                setEditingTagId(tagItem.id);
                                setEditingTagDesc(tagItem.description || '');
                              }
                            }}
                            className="h-6 px-2 text-[11px] text-[var(--primary)] dark:text-[var(--primary)]"
                          >
                            {isEditingThis ? t('common.cancel') : t('common.edit')}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="iconSm"
                            onClick={() => handleDeleteTag(tagItem.id)}
                            className="h-6 w-6 text-muted-foreground hover:text-destructive"
                            title={t('common.delete')}
                            aria-label={t('common.delete')}
                          >
                            ×
                          </Button>
                        </div>
                      </div>

                      {isEditingThis ? (
                        <div className="space-y-2 pt-1">
                          <Textarea
                            rows={2}
                            value={editingTagDesc}
                            onChange={(e) => setEditingTagDesc(e.target.value)}
                            className="min-h-[60px] p-2 bg-background text-xs leading-relaxed"
                          />
                          <div className="flex justify-end">
                            <Button
                              type="button"
                              size="xs"
                              onClick={() => handleSaveTagDescription(tagItem.id)}
                            >
                              {t('common.save')}
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <p className="text-[11px] text-text-secondary leading-relaxed">
                          {tagItem.description || '—'}
                        </p>
                      )}
                    </div>
                  );
                })
              )}
              </div>
              <PaginationControls
                page={tagsPagination.page}
                totalPages={tagsPagination.totalPages}
                onChange={tagsPagination.setPage}
                rangeStart={tagsPagination.rangeStart}
                rangeEnd={tagsPagination.rangeEnd}
                totalItems={tagsPagination.totalItems}
                showSummary
                size="sm"
                scrollTargetRef={tagsListRef}
              />
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2.5: BEHAVIORAL ANALYTICS DASHBOARD */}
      {activeSection === 'analytics' && (
        <div className="space-y-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-serif-display font-bold text-[var(--foreground)] dark:text-[var(--surface-container-low)]">
                {t('admin.analytics.title')}
              </h2>
              <p className="text-xs text-[var(--text-muted)]">{t('admin.analytics.subtitle')}</p>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={fetchCookieAnalytics}
              disabled={analyticsLoading}
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[var(--primary)] dark:text-[var(--primary)] ${
                  analyticsLoading ? 'animate-spin' : ''
                }`}
              />
              <span>{t('admin.analytics.refresh_btn')}</span>
            </Button>
          </div>

          {!analyticsData ? (
            <div className="p-12 text-center text-xs text-[var(--text-muted)] rounded-xl border border-[var(--outline-variant)] dark:border-[var(--outline-variant)]">
              {t('common.loading')}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="p-4 rounded-xl border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-low)]/70 dark:bg-[var(--surface-container-low)] space-y-1">
                  <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                    <span>{t('admin.analytics.kpi_visitors')}</span>
                    <Cookie className="w-4 h-4 text-[var(--primary)] dark:text-[var(--primary)]" />
                  </div>
                  <div className="text-2xl  font-bold text-[var(--foreground)] dark:text-[var(--surface-container-low)]">
                    {toPersianDigits(analyticsData.summary.totalVisitors)}
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-low)]/70 dark:bg-[var(--surface-container-low)] space-y-1">
                  <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                    <span>{t('admin.analytics.kpi_views_likes')}</span>
                    <Heart className="w-4 h-4 text-[var(--primary)] dark:text-[var(--primary)]" />
                  </div>
                  <div className="text-2xl  font-bold text-[var(--foreground)] dark:text-[var(--surface-container-low)]">
                    {toPersianDigits(analyticsData.summary.totalPostViews)} •{' '}
                    <span className="text-[var(--primary)] dark:text-[var(--primary)]">
                      {toPersianDigits(analyticsData.summary.totalLikes)}
                    </span>
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-low)]/70 dark:bg-[var(--surface-container-low)] space-y-1">
                  <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                    <span>{t('admin.analytics.kpi_dwell')}</span>
                    <Clock className="w-4 h-4 text-[var(--primary)] dark:text-[var(--primary)]" />
                  </div>
                  <div className="text-2xl  font-bold text-[var(--foreground)] dark:text-[var(--surface-container-low)]">
                    {t('common.seconds_short', {
                      sec: toPersianDigits(analyticsData.summary.avgDwellSeconds),
                    })}
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-low)]/70 dark:bg-[var(--surface-container-low)] space-y-1">
                  <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                    <span>{t('admin.analytics.kpi_interactions')}</span>
                    <Network className="w-4 h-4 text-[var(--primary)] dark:text-[var(--primary)]" />
                  </div>
                  <div className="text-2xl  font-bold text-[var(--foreground)] dark:text-[var(--surface-container-low)]">
                    {toPersianDigits(analyticsData.summary.totalGraphInteractions)} •{' '}
                    {toPersianDigits(analyticsData.summary.totalFeatureEvents)}
                  </div>
                </div>
              </div>

              <div
                ref={analyticsTableRef}
                className="rounded-xl border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] dark:bg-[var(--surface-container-lowest)] overflow-hidden"
              >
                <div className="px-4 py-3 border-b border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-low)] dark:bg-[var(--surface-container-low)] flex items-center justify-between">
                  <span className="text-xs font-semibold">{t('admin.analytics.top_posts_title')}</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-right border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[var(--outline-variant)] dark:border-[var(--outline-variant)] text-[var(--text-muted)]">
                        <th className="py-2.5 px-4">{t('admin.analytics.col_title')}</th>
                        <th className="py-2.5 px-4">{t('admin.analytics.col_type')}</th>
                        <th className="py-2.5 px-4">{t('admin.analytics.col_readers')}</th>
                        <th className="py-2.5 px-4">{t('admin.analytics.col_views')}</th>
                        <th className="py-2.5 px-4">{t('admin.analytics.col_likes')}</th>
                        <th className="py-2.5 px-4">{t('admin.analytics.col_dwell')}</th>
                        <th className="py-2.5 px-4">{t('admin.analytics.col_scroll')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--outline-variant)] dark:divide-[var(--outline-variant)]">
                      {topPostsPagination.visibleItems.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-12 text-center text-[var(--text-muted)]">
                            <Cookie className="w-6 h-6 mx-auto mb-2 opacity-40 text-[var(--primary)] dark:text-[var(--primary)]" />
                            <span>{t('admin.analytics.empty')}</span>
                          </td>
                        </tr>
                      ) : (
                        topPostsPagination.visibleItems.map((tp) => (
                        <tr key={tp.postId} className="hover:bg-[var(--surface-container-low)]/50 dark:hover:bg-[var(--surface-container-low)]/50">
                          <td className="py-2.5 px-4 font-serif-display font-bold text-sm">
                            {tp.title}
                          </td>
                          <td className="py-2.5 px-4 text-[var(--primary)] dark:text-[var(--primary)] font-medium">
                            {tp.type}
                          </td>
                          <td className="py-2.5 px-4 ">
                            {toPersianDigits(tp.uniqueReaders)}
                          </td>
                          <td className="py-2.5 px-4 ">
                            {toPersianDigits(tp.totalViews)}
                          </td>
                          <td className="py-2.5 px-4  font-semibold text-[var(--primary)] dark:text-[var(--primary)]">
                            ♥ {toPersianDigits(tp.likesCount)}
                          </td>
                          <td className="py-2.5 px-4 ">
                            {t('common.seconds_short', {
                              sec: toPersianDigits(tp.avgDwellSeconds),
                            })}
                          </td>
                          <td className="py-2.5 px-4  text-emerald-700 dark:text-emerald-400">
                            {t('common.percent', { val: toPersianDigits(tp.avgScrollPct) })}
                          </td>
                        </tr>
                      ))
                    )}
                    </tbody>
                  </table>
                </div>
                <div className="px-4 py-3 border-t border-[var(--outline-variant)] dark:border-[var(--outline-variant)]">
                  <PaginationControls
                    page={topPostsPagination.page}
                    totalPages={topPostsPagination.totalPages}
                    onChange={topPostsPagination.setPage}
                    rangeStart={topPostsPagination.rangeStart}
                    rangeEnd={topPostsPagination.rangeEnd}
                    totalItems={topPostsPagination.totalItems}
                    showSummary
                    size="sm"
                    scrollTargetRef={analyticsTableRef}
                  />
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* SECTION 3: ARCHITECTURE */}
      {activeSection === 'airgap' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="p-5 rounded-xl border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-low)]/60 dark:bg-[var(--surface-container-low)] space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--primary)] dark:text-[var(--primary)]">
              <CheckCircle2 className="w-4 h-4" />
              <span>{t('admin.arch.card1_title')}</span>
            </div>
            <p className="text-xs text-[var(--text-secondary)] dark:text-[var(--text-secondary)] leading-relaxed">
              {t('admin.arch.card1_desc')}
            </p>
          </div>

          <div className="p-5 rounded-xl border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-low)]/60 dark:bg-[var(--surface-container-low)] space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--primary)] dark:text-[var(--primary)]">
              <CheckCircle2 className="w-4 h-4" />
              <span>{t('admin.arch.card2_title')}</span>
            </div>
            <p className="text-xs text-[var(--text-secondary)] dark:text-[var(--text-secondary)] leading-relaxed">
              {t('admin.arch.card2_desc')}
            </p>
          </div>

          <div className="p-5 rounded-xl border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-low)]/60 dark:bg-[var(--surface-container-low)] space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--primary)] dark:text-[var(--primary)]">
              <CheckCircle2 className="w-4 h-4" />
              <span>{t('admin.arch.card3_title')}</span>
            </div>
            <p className="text-xs text-[var(--text-secondary)] dark:text-[var(--text-secondary)] leading-relaxed">
              {t('admin.arch.card3_desc')}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
