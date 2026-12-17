import React, { useState, useEffect } from 'react';
import {
  Server,
  KeyRound,
  UserPlus,
  CheckCircle2,
  ArrowLeft,
  ArrowRight,
  UploadCloud,
  Shield,
  FileText,
  Folder,
  AlertCircle,
  Lock,
  RefreshCw,
  GitCompareArrows,
  AlertTriangle,
  DownloadCloud,
  Check,
} from 'lucide-react';
import type { PostRecord, UserRecord, UserRole } from '../types/folio';
import {
  applyPulledPostsToOfflineVault,
  getLocalOfflinePostsForMigration,
  getLocalServerConnectionState,
  saveLocalServerConnectionState,
  setForcedOfflineLocalMode,
} from '../lib/offlineEngine';
import {
  buildLocalManifestItem,
  type SyncDeltaState,
  type SyncPlanItem,
  type SyncPlanSummary,
  type SyncResolutionAction,
} from '../lib/syncEngine';
import {
  formatDateShort,
  getOrCreateVisitorCookieHash,
  setAuthToken,
  VISITOR_COOKIE_NAME,
  writeBrowserCookie,
} from '../lib/utils';
import { t, toPersianDigits } from '../lib/i18n';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select';

interface TeamServerSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: UserRecord | null;
  offlineModeActive: boolean;
  onConnectedAndSynced: (user: UserRecord) => Promise<void> | void;
}

export const TeamServerSyncModal: React.FC<TeamServerSyncModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  offlineModeActive,
  onConnectedAndSynced,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);

  const [serverUrl, setServerUrl] = useState<string>(() => {
    const saved = getLocalServerConnectionState().connectedServerUrl;
    return saved || (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000');
  });
  const [secretKey, setSecretKey] = useState<string>('FOLIO-WRITER-INVITE-2026');
  const [verifyingKey, setVerifyingKey] = useState<boolean>(false);
  const [verifiedRole, setVerifiedRole] = useState<'ADMIN' | 'EDITOR' | null>(null);
  const [verifiedRoleLabel, setVerifiedRoleLabel] = useState<string>('');
  const [step1Error, setStep1Error] = useState<string | null>(null);

  const [authMode, setAuthMode] = useState<'register' | 'login'>('register');
  const [username, setUsername] = useState<string>('');
  const [displayName, setDisplayName] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [connectingAccount, setConnectingAccount] = useState<boolean>(false);
  const [connectedUser, setConnectedUser] = useState<UserRecord | null>(null);
  const [connectedToken, setConnectedToken] = useState<string | null>(null);
  const [step2Error, setStep2Error] = useState<string | null>(null);

  const [localPosts, setLocalPosts] = useState<PostRecord[]>([]);
  const [selectedPostIds, setSelectedPostIds] = useState<Record<string, boolean>>({});
  const [postTargetActions, setPostTargetActions] = useState<
    Record<string, 'DRAFT' | 'PENDING_REVIEW' | 'RELEASED'>
  >({});
  const [syncPlan, setSyncPlan] = useState<SyncPlanSummary | null>(null);
  const [planLoading, setPlanLoading] = useState<boolean>(false);
  const [itemResolutions, setItemResolutions] = useState<Record<string, SyncResolutionAction>>({});
  const [showUnchangedItems, setShowUnchangedItems] = useState<boolean>(false);
  const [syncingPosts, setSyncingPosts] = useState<boolean>(false);
  const [syncSuccessSummary, setSyncSuccessSummary] = useState<string | null>(null);
  const [step3Error, setStep3Error] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const hash = getOrCreateVisitorCookieHash();
    const postsFromVault = getLocalOfflinePostsForMigration(hash);
    setLocalPosts(postsFromVault);

    const conn = getLocalServerConnectionState();
    const initialSelected: Record<string, boolean> = {};
    const initialActions: Record<string, 'DRAFT' | 'PENDING_REVIEW' | 'RELEASED'> = {};

    for (const p of postsFromVault) {
      const isCustomLocal = p.id.startsWith('post-local-') || Boolean(p.obsidianFolder);
      const alreadySynced = Boolean(conn.syncedPostIds[p.id]);
      initialSelected[p.id] = isCustomLocal && !alreadySynced;
      initialActions[p.id] = p.status === 'RELEASED' ? 'PENDING_REVIEW' : 'DRAFT';
    }
    setSelectedPostIds(initialSelected);
    setPostTargetActions(initialActions);
    setSyncPlan(null);
    setItemResolutions({});
    setShowUnchangedItems(false);
    setStep1Error(null);
    setStep2Error(null);
    setStep3Error(null);
    setSyncSuccessSummary(null);

    if (
      currentUser &&
      currentUser.id !== 'usr-local-vault' &&
      !currentUser.id.startsWith('usr-offline-') &&
      !offlineModeActive
    ) {
      setConnectedUser(currentUser);
      setVerifiedRole(currentUser.role === 'ADMIN' ? 'ADMIN' : 'EDITOR');
      setStep(3);
    } else {
      setStep(1);
    }
  }, [isOpen, currentUser, offlineModeActive]);

  const liveServerFetch = async (path: string, options: RequestInit = {}) => {
    const hash = getOrCreateVisitorCookieHash();
    const headers = new Headers(options.headers || {});
    headers.set('X-Folio-Visitor-Hash', hash);
    headers.set('Content-Type', 'application/json');
    if (connectedToken) {
      headers.set('Authorization', `Bearer ${connectedToken}`);
    }
    const cleanBase = serverUrl.trim().replace(/\/+$/, '');
    const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
    const targetUrl =
      !cleanBase || cleanBase === currentOrigin ? path : `${cleanBase}${path}`;
    return window.fetch(targetUrl, {
      ...options,
      headers,
      credentials: 'include',
    });
  };

  const handleVerifyServerAndKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setStep1Error(null);
    setVerifyingKey(true);
    try {
      const res = await liveServerFetch('/api/team/verify-key', {
        method: 'POST',
        body: JSON.stringify({ secretKey: secretKey.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.valid) {
        setStep1Error(data.error || t('teamsync.error_invalid_key'));
        return;
      }
      setVerifiedRole(data.assignedRole);
      setVerifiedRoleLabel(data.roleLabel || data.assignedRole);
      setStep(2);
    } catch {
      setStep1Error(t('teamsync.error_server_unreachable'));
    } finally {
      setVerifyingKey(false);
    }
  };

  const handleConnectAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setStep2Error(null);
    setConnectingAccount(true);
    try {
      const res = await liveServerFetch('/api/team/connect-account', {
        method: 'POST',
        body: JSON.stringify({
          mode: authMode,
          secretKey: secretKey.trim(),
          username: username.trim(),
          displayName: displayName.trim() || username.trim(),
          password,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStep2Error(data.error || t('teamsync.error_auth_failed'));
        return;
      }

      if (data.token) {
        setAuthToken(data.token);
        setConnectedToken(data.token);
      }
      if (data.mergedCookieHash) {
        writeBrowserCookie(VISITOR_COOKIE_NAME, data.mergedCookieHash);
        try {
          localStorage.setItem(VISITOR_COOKIE_NAME, data.mergedCookieHash);
        } catch {
          // ignore
        }
      }

      setConnectedUser(data.user);
      setVerifiedRole(data.assignedRole || data.user?.role || 'EDITOR');
      saveLocalServerConnectionState({
        connectedServerUrl: serverUrl.trim(),
        connectedUsername: data.user?.username || username.trim(),
        connectedDisplayName: data.user?.displayName || displayName.trim(),
        connectedRole: (data.assignedRole || data.user?.role || 'EDITOR') as UserRole,
      });

      setStep(3);
    } catch {
      setStep2Error(t('teamsync.error_auth_network'));
    } finally {
      setConnectingAccount(false);
    }
  };

  const loadBidirectionalSyncPlan = async (postsOverride?: PostRecord[]) => {
    setPlanLoading(true);
    setStep3Error(null);
    try {
      const hash = getOrCreateVisitorCookieHash();
      const sourcePosts = postsOverride || getLocalOfflinePostsForMigration(hash);
      setLocalPosts(sourcePosts);
      const conn = getLocalServerConnectionState();
      const syncedIds = conn.syncedPostIds || {};
      const syncedFingerprints = conn.syncedPostFingerprints || {};

      const localManifest = sourcePosts.map((p) =>
        buildLocalManifestItem(p, syncedIds, syncedFingerprints)
      );

      const res = await liveServerFetch('/api/team/sync-plan', {
        method: 'POST',
        body: JSON.stringify({ localManifest, includeRemoteOnly: true }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setStep3Error(errData.error || t('teamsync.error_sync_failed'));
        return;
      }
      const data = await res.json();
      const plan = data.plan as SyncPlanSummary | undefined;
      if (!plan) return;
      setSyncPlan(plan);

      const nextResolutions: Record<string, SyncResolutionAction> = {};
      const nextSelected: Record<string, boolean> = {};
      const nextActions: Record<string, 'DRAFT' | 'PENDING_REVIEW' | 'RELEASED'> = {
        ...postTargetActions,
      };
      for (const item of plan.items) {
        nextResolutions[item.key] = item.defaultResolution;
        nextSelected[item.key] = item.deltaState !== 'UNCHANGED';
        if (item.localId && !nextActions[item.localId]) {
          nextActions[item.localId] =
            item.localStatus === 'RELEASED'
              ? verifiedRole === 'ADMIN'
                ? 'RELEASED'
                : 'PENDING_REVIEW'
              : 'DRAFT';
        }
      }
      setItemResolutions(nextResolutions);
      setSelectedPostIds(nextSelected);
      setPostTargetActions(nextActions);
    } catch {
      setStep3Error(t('teamsync.error_server_unreachable'));
    } finally {
      setPlanLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && step === 3 && connectedUser) {
      void loadBidirectionalSyncPlan();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, step, connectedUser?.id, connectedToken]);

  const handleSyncSelectedPosts = async (skipPostMigration = false) => {
    setStep3Error(null);
    setSyncingPosts(true);
    try {
      let pushedCount = 0;
      let pulledCount = 0;
      let syncedMap: Record<string, string> = {};
      let syncedFingerprints: Record<string, string> = {};

      if (!skipPostMigration) {
        const localById = new Map<string, PostRecord>();
        for (const p of localPosts) localById.set(p.id, p);

        const planItems = syncPlan?.items || [];
        const payloadItems = planItems
          .filter((item) => selectedPostIds[item.key] && (itemResolutions[item.key] || item.defaultResolution) !== 'skip')
          .map((item) => {
            const resolution = itemResolutions[item.key] || item.defaultResolution;
            const localPost = item.localId ? localById.get(item.localId) : undefined;
            return {
              localPost,
              serverId: item.serverId,
              targetAction: (item.localId && postTargetActions[item.localId]) || 'DRAFT',
              resolution,
              expectedServerFingerprint: item.remoteFingerprint,
              forceOverwrite: item.deltaState === 'CONFLICT' && resolution === 'push_local',
            };
          });

        if (payloadItems.length > 0) {
          const res = await liveServerFetch('/api/team/sync-posts', {
            method: 'POST',
            body: JSON.stringify({ items: payloadItems }),
          });
          const data = await res.json();
          if (!res.ok) {
            setStep3Error(data.error || t('teamsync.error_sync_failed'));
            return;
          }
          pushedCount = Number(data.pushedCount || 0);
          pulledCount = Number(data.pulledCount || 0);
          syncedMap = data.syncedMap || {};
          syncedFingerprints = data.syncedFingerprints || {};

          if (Array.isArray(data.pulledPosts) && data.pulledPosts.length > 0) {
            const hash = getOrCreateVisitorCookieHash();
            applyPulledPostsToOfflineVault(data.pulledPosts as PostRecord[], hash);
          }

          if (Array.isArray(data.conflicts) && data.conflicts.length > 0) {
            setStep3Error(
              data.conflicts[0]?.reason || t('teamsync.delta.conflict_server_warning')
            );
            await loadBidirectionalSyncPlan();
            return;
          }
        }
      }

      setForcedOfflineLocalMode(false);
      saveLocalServerConnectionState({
        connectedServerUrl: serverUrl.trim(),
        lastSyncedAt: new Date().toISOString(),
        syncedPostIds: syncedMap,
        syncedPostFingerprints: syncedFingerprints,
      });

      setSyncSuccessSummary(
        skipPostMigration || (pushedCount === 0 && pulledCount === 0)
          ? t('teamsync.success_connected_only')
          : t('teamsync.delta.success_bidirectional', {
              pushed: toPersianDigits(pushedCount),
              pulled: toPersianDigits(pulledCount),
            })
      );

      if (connectedUser) {
        await onConnectedAndSynced(connectedUser);
      }
      setTimeout(() => {
        onClose();
      }, 900);
    } catch {
      setStep3Error(t('teamsync.error_sync_failed'));
    } finally {
      setSyncingPosts(false);
    }
  };

  const planItems = syncPlan?.items || [];
  const visiblePlanItems = showUnchangedItems
    ? planItems
    : planItems.filter((item) => item.deltaState !== 'UNCHANGED');
  const selectedCount = planItems.filter(
    (item) =>
      selectedPostIds[item.key] &&
      (itemResolutions[item.key] || item.defaultResolution) !== 'skip'
  ).length;
  const connState = getLocalServerConnectionState();

  const deltaBadgeStyle = (state: SyncDeltaState): string => {
    switch (state) {
      case 'CONFLICT':
        return 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/40';
      case 'LOCAL_AHEAD':
      case 'NEW_LOCAL':
        return 'bg-[var(--primary)]/10 text-[var(--primary)] dark:text-[var(--primary)] border-[var(--primary)]/30 dark:border-[var(--primary)]/30';
      case 'SERVER_AHEAD':
      case 'NEW_REMOTE':
        return 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/30';
      case 'UNCHANGED':
      default:
        return 'bg-surface text-muted-foreground border-border';
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col p-0">
        <DialogHeader className="px-5 sm:px-6 py-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--primary)] dark:text-[var(--primary)]">
            <Server className="w-3.5 h-3.5" />
            <span>{t('teamsync.eyebrow')}</span>
          </div>
          <DialogTitle>{t('teamsync.title')}</DialogTitle>
        </DialogHeader>

        {/* 3-Step Progress Bar */}
        <div className="px-5 sm:px-6 py-3 border-b border-border bg-background flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex items-center gap-3 sm:gap-4">
            <button
              type="button"
              onClick={() => setStep(1)}
              className={`inline-flex items-center gap-1.5 font-medium cursor-pointer transition-colors ${
                step === 1
                  ? 'text-[var(--primary)] dark:text-[var(--primary)] font-bold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <span className="w-5 h-5 rounded-full border border-current flex items-center justify-center text-[11px]">
                {toPersianDigits(1)}
              </span>
              <span>{t('teamsync.step1_label')}</span>
            </button>

            <span className="text-border">←</span>

            <button
              type="button"
              disabled={!verifiedRole}
              onClick={() => verifiedRole && setStep(2)}
              className={`inline-flex items-center gap-1.5 font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors ${
                step === 2
                  ? 'text-[var(--primary)] dark:text-[var(--primary)] font-bold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <span className="w-5 h-5 rounded-full border border-current flex items-center justify-center text-[11px]">
                {toPersianDigits(2)}
              </span>
              <span>{t('teamsync.step2_label')}</span>
            </button>

            <span className="text-border">←</span>

            <button
              type="button"
              disabled={!connectedUser}
              onClick={() => connectedUser && setStep(3)}
              className={`inline-flex items-center gap-1.5 font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors ${
                step === 3
                  ? 'text-[var(--primary)] dark:text-[var(--primary)] font-bold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <span className="w-5 h-5 rounded-full border border-current flex items-center justify-center text-[11px]">
                {toPersianDigits(3)}
              </span>
              <span>
                {t('teamsync.step3_label', { count: toPersianDigits(localPosts.length) })}
              </span>
            </button>
          </div>

          {connState.lastSyncedAt && (
            <span className="text-[11px] text-muted-foreground">
              {t('teamsync.last_synced', { date: formatDateShort(connState.lastSyncedAt) })}
            </span>
          )}
        </div>

        <div className="p-5 sm:p-6 space-y-6 overflow-y-auto flex-1">
          {/* STEP 1: SERVER URL & DUAL SECRET KEY */}
          {step === 1 && (
            <form onSubmit={handleVerifyServerAndKey} className="space-y-5">
              <div className="p-4 rounded-xl border border-border bg-surface/60 space-y-2 text-xs leading-relaxed text-text-secondary">
                <p className="font-semibold text-foreground">
                  {t('teamsync.step1_info_title')}
                </p>
                <p>{t('teamsync.step1_info_desc')}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setSecretKey('FOLIO-WRITER-INVITE-2026')}
                    className={`p-3 rounded-lg border text-right transition-colors cursor-pointer ${
                      secretKey === 'FOLIO-WRITER-INVITE-2026'
                        ? 'border-[var(--primary)] dark:border-[var(--primary)] bg-[var(--primary)]/10 dark:bg-[var(--primary)]/10'
                        : 'border-border bg-card hover:border-[var(--primary)]/50'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-bold text-foreground">
                      <span>{t('teamsync.writer_key_title')}</span>
                      <span className="text-[10px] font-normal text-[var(--primary)] dark:text-[var(--primary)]">
                        {t('teamsync.quick_select')}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-muted-foreground mt-1" dir="ltr">
                      FOLIO-WRITER-INVITE-2026
                    </div>
                    <div className="text-[11px] text-muted-foreground mt-1">
                      {t('teamsync.writer_key_desc')}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSecretKey('FOLIO-ADMIN-MASTER-2026')}
                    className={`p-3 rounded-lg border text-right transition-colors cursor-pointer ${
                      secretKey === 'FOLIO-ADMIN-MASTER-2026'
                        ? 'border-[var(--primary)] dark:border-[var(--primary)] bg-[var(--primary)]/10 dark:bg-[var(--primary)]/10'
                        : 'border-border bg-card hover:border-[var(--primary)]/50'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-bold text-foreground">
                      <span>{t('teamsync.admin_key_title')}</span>
                      <span className="text-[10px] font-normal text-[var(--primary)] dark:text-[var(--primary)]">
                        {t('teamsync.quick_select')}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-muted-foreground mt-1" dir="ltr">
                      FOLIO-ADMIN-MASTER-2026
                    </div>
                    <div className="text-[11px] text-muted-foreground mt-1">
                      {t('teamsync.admin_key_desc')}
                    </div>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="teamsync-server-url">{t('teamsync.server_url_label')}</Label>
                  <Input
                    id="teamsync-server-url"
                    type="url"
                    required
                    value={serverUrl}
                    onChange={(e) => setServerUrl(e.target.value)}
                    placeholder="https://folio.example.com"
                    className="text-xs font-mono"
                    dir="ltr"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="teamsync-secret-key">{t('teamsync.secret_key_label')}</Label>
                  <div className="relative">
                    <KeyRound className="w-3.5 h-3.5 text-[var(--primary)] dark:text-[var(--primary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <Input
                      id="teamsync-secret-key"
                      type="text"
                      required
                      value={secretKey}
                      onChange={(e) => setSecretKey(e.target.value)}
                      placeholder="FOLIO-WRITER-INVITE-2026"
                      className="pl-9 text-xs font-mono"
                      dir="ltr"
                    />
                  </div>
                </div>
              </div>

              {step1Error && (
                <div className="p-3 rounded-lg border border-destructive/30 bg-destructive/10 text-xs text-destructive dark:text-[var(--error)] flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{step1Error}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-border">
                <Button type="button" variant="outline" size="sm" onClick={onClose}>
                  {t('common.cancel')}
                </Button>
                <Button type="submit" size="sm" disabled={verifyingKey}>
                  <span>
                    {verifyingKey ? t('teamsync.verifying_btn') : t('teamsync.verify_next_btn')}
                  </span>
                  <ArrowLeft className="w-3.5 h-3.5" />
                </Button>
              </div>
            </form>
          )}

          {/* STEP 2: ACCOUNT REGISTRATION OR LOGIN ON LIVE SERVER */}
          {step === 2 && (
            <form onSubmit={handleConnectAccount} className="space-y-5">
              <div className="p-3.5 rounded-xl border border-emerald-600/30 bg-emerald-500/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-semibold">
                  <Shield className="w-4 h-4 shrink-0" />
                  <span>
                    {t('teamsync.key_verified_banner', { role: verifiedRoleLabel })}
                  </span>
                </div>
                <Button
                  type="button"
                  variant="link"
                  size="xs"
                  onClick={() => setStep(1)}
                  className="text-muted-foreground"
                >
                  {t('teamsync.change_key_btn')}
                </Button>
              </div>

              <Tabs
                value={authMode}
                onValueChange={(v) => setAuthMode(v as 'register' | 'login')}
              >
                <TabsList>
                  <TabsTrigger value="register">{t('teamsync.mode_register')}</TabsTrigger>
                  <TabsTrigger value="login">{t('teamsync.mode_login')}</TabsTrigger>
                </TabsList>
              </Tabs>

              <p className="text-xs text-muted-foreground leading-relaxed">
                {t('teamsync.step2_desc')}
              </p>

              {authMode === 'login' && (
                <div className="p-3 rounded-lg border border-border bg-surface/60 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-muted-foreground">{t('teamsync.preset_accounts_label')}</span>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => {
                        setUsername('elena');
                        setPassword('editor123');
                      }}
                    >
                      @elena
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => {
                        setUsername('admin');
                        setPassword('admin123');
                      }}
                    >
                      @admin
                    </Button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="teamsync-username">{t('modal.auth.username')}</Label>
                  <Input
                    id="teamsync-username"
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="nima_writer"
                    className="text-xs"
                    dir="ltr"
                  />
                </div>

                {authMode === 'register' && (
                  <div className="space-y-1.5">
                    <Label htmlFor="teamsync-display-name">{t('modal.auth.display_name')}</Label>
                    <Input
                      id="teamsync-display-name"
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="text-xs"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="teamsync-password">{t('modal.auth.password')}</Label>
                  <Input
                    id="teamsync-password"
                    type="password"
                    required
                    minLength={4}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="text-xs"
                    dir="ltr"
                  />
                </div>
              </div>

              {step2Error && (
                <div className="p-3 rounded-lg border border-destructive/30 bg-destructive/10 text-xs text-destructive dark:text-[var(--error)] flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{step2Error}</span>
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-3 border-t border-border">
                <Button type="button" variant="outline" size="sm" onClick={() => setStep(1)}>
                  <ArrowRight className="w-3.5 h-3.5" />
                  <span>{t('common.back')}</span>
                </Button>
                <Button type="submit" size="sm" disabled={connectingAccount}>
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>
                    {connectingAccount
                      ? t('teamsync.connecting_btn')
                      : authMode === 'register'
                      ? t('teamsync.register_next_btn')
                      : t('teamsync.login_next_btn')}
                  </span>
                </Button>
              </div>
            </form>
          )}

          {/* STEP 3: BIDIRECTIONAL CONFLICT DETECTION & DELTA RE-SYNC WIZARD */}
          {step === 3 && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl border border-border bg-surface/60 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="text-muted-foreground">{t('teamsync.connected_as')} </span>
                  <strong className="text-foreground">
                    {connectedUser?.displayName} (@{connectedUser?.username})
                  </strong>
                  <span className="mx-1.5">|</span>
                  <span className="text-[var(--primary)] dark:text-[var(--primary)] font-semibold">
                    {verifiedRole === 'ADMIN' ? t('app.role.admin') : t('app.role.editor')}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    disabled={planLoading}
                    onClick={() => void loadBidirectionalSyncPlan()}
                  >
                    <RefreshCw className={`w-3 h-3 ${planLoading ? 'animate-spin' : ''}`} />
                    <span>{t('teamsync.delta.refresh_btn')}</span>
                  </Button>
                  <Button
                    type="button"
                    variant="link"
                    size="xs"
                    onClick={() => {
                      const next: Record<string, boolean> = {};
                      visiblePlanItems.forEach((item) => {
                        next[item.key] = true;
                      });
                      setSelectedPostIds(next);
                    }}
                  >
                    {t('teamsync.select_all', { count: toPersianDigits(visiblePlanItems.length) })}
                  </Button>
                  <span className="text-border">|</span>
                  <Button
                    type="button"
                    variant="link"
                    size="xs"
                    onClick={() => setSelectedPostIds({})}
                    className="text-muted-foreground"
                  >
                    {t('teamsync.deselect_all')}
                  </Button>
                </div>
              </div>

              {/* Delta Summary Bar */}
              {syncPlan && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-border bg-card text-[11px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <GitCompareArrows className="w-3.5 h-3.5 text-[var(--primary)] dark:text-[var(--primary)]" />
                    {syncPlan.counts.CONFLICT > 0 && (
                      <span className="px-2 py-0.5 rounded-md border font-semibold bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/40">
                        {t('teamsync.delta.summary_conflict', {
                          count: toPersianDigits(syncPlan.counts.CONFLICT),
                        })}
                      </span>
                    )}
                    {syncPlan.counts.LOCAL_AHEAD > 0 && (
                      <span className="px-2 py-0.5 rounded-md border bg-[var(--primary)]/10 text-[var(--primary)] dark:text-[var(--primary)] border-[var(--primary)]/30">
                        {t('teamsync.delta.summary_local_ahead', {
                          count: toPersianDigits(syncPlan.counts.LOCAL_AHEAD),
                        })}
                      </span>
                    )}
                    {syncPlan.counts.NEW_LOCAL > 0 && (
                      <span className="px-2 py-0.5 rounded-md border bg-[var(--primary)]/10 text-[var(--primary)] dark:text-[var(--primary)] border-[var(--primary)]/30">
                        {t('teamsync.delta.summary_new_local', {
                          count: toPersianDigits(syncPlan.counts.NEW_LOCAL),
                        })}
                      </span>
                    )}
                    {syncPlan.counts.SERVER_AHEAD > 0 && (
                      <span className="px-2 py-0.5 rounded-md border bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/30">
                        {t('teamsync.delta.summary_server_ahead', {
                          count: toPersianDigits(syncPlan.counts.SERVER_AHEAD),
                        })}
                      </span>
                    )}
                    {syncPlan.counts.NEW_REMOTE > 0 && (
                      <span className="px-2 py-0.5 rounded-md border bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/30">
                        {t('teamsync.delta.summary_new_remote', {
                          count: toPersianDigits(syncPlan.counts.NEW_REMOTE),
                        })}
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-md border border-border bg-surface text-muted-foreground">
                      {t('teamsync.delta.summary_unchanged', {
                        count: toPersianDigits(syncPlan.counts.UNCHANGED),
                      })}
                    </span>
                  </div>

                  {syncPlan.counts.UNCHANGED > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowUnchangedItems((v) => !v)}
                      className="text-[11px] font-medium text-[var(--primary)] dark:text-[var(--primary)] hover:underline cursor-pointer"
                    >
                      {showUnchangedItems
                        ? t('teamsync.delta.hide_unchanged')
                        : t('teamsync.delta.show_unchanged', {
                            count: toPersianDigits(syncPlan.counts.UNCHANGED),
                          })}
                    </button>
                  )}
                </div>
              )}

              {planLoading ? (
                <div className="py-10 text-center text-xs text-muted-foreground">
                  {t('teamsync.delta.analyzing')}
                </div>
              ) : visiblePlanItems.length === 0 ? (
                <div className="py-8 px-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-center text-xs text-emerald-800 dark:text-emerald-300 flex flex-col items-center gap-2">
                  <Check className="w-5 h-5" />
                  <span>{t('teamsync.delta.all_up_to_date')}</span>
                </div>
              ) : (
                <div className="space-y-2.5 max-h-72 overflow-y-auto pl-1">
                  {visiblePlanItems.map((item: SyncPlanItem) => {
                    const isChecked = Boolean(selectedPostIds[item.key]);
                    const resolution = itemResolutions[item.key] || item.defaultResolution;
                    const needsTargetStatus =
                      item.localId !== null &&
                      (resolution === 'push_local' || resolution === 'keep_both');
                    const action = (item.localId && postTargetActions[item.localId]) || 'DRAFT';
                    const isConflict = item.deltaState === 'CONFLICT';

                    return (
                      <div
                        key={item.key}
                        className={`p-3.5 rounded-xl border transition-colors space-y-2.5 ${
                          isConflict
                            ? 'border-amber-500/50 bg-amber-500/5'
                            : isChecked
                            ? 'border-[var(--primary)] dark:border-[var(--primary)] bg-[var(--primary)]/5 dark:bg-[var(--primary)]/10'
                            : 'border-border bg-card'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <label className="flex items-start gap-3 cursor-pointer flex-1 min-w-[220px]">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) =>
                                setSelectedPostIds((prev) => ({
                                  ...prev,
                                  [item.key]: e.target.checked,
                                }))
                              }
                              className="mt-1 rounded border-[var(--primary)] text-[var(--primary)] focus:ring-[var(--primary)]"
                            />
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-serif-display font-bold text-foreground">
                                  {item.title}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${deltaBadgeStyle(
                                    item.deltaState
                                  )}`}
                                >
                                  {t(`teamsync.delta.state_${item.deltaState}`)}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                                <span className="inline-flex items-center gap-1">
                                  <FileText className="w-3 h-3" />
                                  <span>
                                    {t('teamsync.blocks_count', {
                                      count: toPersianDigits(
                                        item.localId ? item.localBlockCount : item.remoteBlockCount
                                      ),
                                    })}
                                  </span>
                                </span>
                                {item.obsidianFolder && (
                                  <>
                                    <span>|</span>
                                    <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                                      <Folder className="w-3 h-3" />
                                      <span>{item.obsidianFolder}</span>
                                    </span>
                                  </>
                                )}
                                {item.remoteUpdatedAt && (
                                  <>
                                    <span>|</span>
                                    <span>{formatDateShort(item.remoteUpdatedAt)}</span>
                                  </>
                                )}
                              </div>
                            </div>
                          </label>

                          <div className="flex flex-wrap items-center gap-2">
                            <Select
                              value={resolution}
                              disabled={!isChecked}
                              onValueChange={(val) =>
                                setItemResolutions((prev) => ({
                                  ...prev,
                                  [item.key]: val as SyncResolutionAction,
                                }))
                              }
                            >
                              <SelectTrigger
                                className="w-40 h-8 text-xs"
                                aria-label={t('teamsync.delta.resolution_label')}
                              >
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {item.localId && item.canPushToServer && (
                                  <SelectItem value="push_local">
                                    {t('teamsync.delta.res_push_local')}
                                  </SelectItem>
                                )}
                                {item.serverId && (
                                  <SelectItem value="pull_server">
                                    {t('teamsync.delta.res_pull_server')}
                                  </SelectItem>
                                )}
                                {item.localId && item.serverId && (
                                  <SelectItem value="keep_both">
                                    {t('teamsync.delta.res_keep_both')}
                                  </SelectItem>
                                )}
                                <SelectItem value="skip">{t('teamsync.delta.res_skip')}</SelectItem>
                              </SelectContent>
                            </Select>

                            {needsTargetStatus && item.localId && (
                              <Select
                                value={action}
                                disabled={!isChecked}
                                onValueChange={(val) =>
                                  setPostTargetActions((prev) => ({
                                    ...prev,
                                    [item.localId!]: val as 'DRAFT' | 'PENDING_REVIEW' | 'RELEASED',
                                  }))
                                }
                              >
                                <SelectTrigger className="w-36 h-8 text-xs">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="DRAFT">{t('teamsync.action_draft')}</SelectItem>
                                  <SelectItem value="PENDING_REVIEW">
                                    {t('teamsync.action_review')}
                                  </SelectItem>
                                  {verifiedRole === 'ADMIN' && (
                                    <SelectItem value="RELEASED">
                                      {t('teamsync.action_publish')}
                                    </SelectItem>
                                  )}
                                </SelectContent>
                              </Select>
                            )}
                          </div>
                        </div>

                        {isConflict && item.diffSummary && (
                          <div className="px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-900 dark:text-amber-200 flex flex-wrap items-center gap-2">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {t('teamsync.delta.conflict_hint', {
                                localBlocks: toPersianDigits(item.diffSummary.localBlockCount),
                                remoteBlocks: toPersianDigits(item.diffSummary.remoteBlockCount),
                              })}
                            </span>
                            {item.diffSummary.titleChanged && item.remoteTitle && (
                              <span className="font-semibold">
                                {t('teamsync.delta.diff_title', { remoteTitle: item.remoteTitle })}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {verifiedRole !== 'ADMIN' && (
                <div className="p-3 rounded-lg border border-border bg-surface/60 text-[11px] text-text-secondary flex items-center gap-2">
                  <Lock className="w-3.5 h-3.5 text-[var(--primary)] dark:text-[var(--primary)] shrink-0" />
                  <span>{t('teamsync.moderation_notice')}</span>
                </div>
              )}

              {step3Error && (
                <div className="p-3 rounded-lg border border-destructive/30 bg-destructive/10 text-xs text-destructive dark:text-[var(--error)] flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{step3Error}</span>
                </div>
              )}

              {syncSuccessSummary && (
                <div className="p-3.5 rounded-lg border border-emerald-600/40 bg-emerald-500/15 text-xs text-emerald-800 dark:text-emerald-300 font-semibold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{syncSuccessSummary}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-border">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={syncingPosts}
                  onClick={() => handleSyncSelectedPosts(true)}
                >
                  {t('teamsync.skip_migration_btn')}
                </Button>

                <Button
                  type="button"
                  size="sm"
                  disabled={syncingPosts || planLoading}
                  onClick={() => handleSyncSelectedPosts(false)}
                >
                  {selectedCount > 0 ? (
                    <UploadCloud className="w-4 h-4" />
                  ) : (
                    <DownloadCloud className="w-4 h-4" />
                  )}
                  <span>
                    {syncingPosts
                      ? t('teamsync.syncing_btn')
                      : t('teamsync.sync_selected_btn', { count: toPersianDigits(selectedCount) })}
                  </span>
                </Button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
