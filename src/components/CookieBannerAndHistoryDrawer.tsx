import React, { useState, useEffect } from 'react';
import {
  Check,
  Cookie,
  Heart,
  Clock,
  BookOpen,
  Hash,
  RotateCcw,
  Sliders,
  ArrowLeft,
  Sparkles,
  UserPlus,
  LogIn,
  Highlighter,
  MessageSquareText,
  Trash2,
  Edit3,
  Link2,
  Bookmark,
  PlayCircle,
  MoreHorizontal,
  MoreVertical,
  Printer,
  FileText,
} from 'lucide-react';
import type {
  PostRecord,
  TextDirection,
  UserRecord,
  VisitorPreferences,
  VisitorProfile,
} from '../types/folio';
import { formatDateShort, formatDateTime } from '../lib/utils';
import { t, toPersianDigits } from '../lib/i18n';
import { exportNotesToPdf, exportNotesToMarkdown } from '../lib/notesExport';
import { useLoadMore, LoadMoreButton } from './Pagination';
import { AnimatedPresence } from './MotionPrimitives';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';
import { Label } from './ui/label';
import { Switch } from './ui/switch';
import { Separator } from './ui/separator';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from './ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from './ui/alert-dialog';

// ============================================================================
// 1. PERSISTENT BOTTOM COOKIE CONSENT BANNER
// ============================================================================
interface PersistentCookieBannerProps {
  visitorProfile: VisitorProfile | null;
  onAcceptConsent: () => void;
  onOpenHistoryDrawer: () => void;
}

export const PersistentCookieBanner: React.FC<PersistentCookieBannerProps> = ({
  visitorProfile,
  onAcceptConsent,
  onOpenHistoryDrawer,
}) => {
  const isVisible = Boolean(visitorProfile && !visitorProfile.consentAccepted);

  return (
    <AnimatedPresence
      present={isVisible}
      variant="banner"
      className="fixed inset-x-0 bottom-0 z-40"
    >
      <aside
        aria-label={t('drawer.cookie.banner_title')}
        dir="rtl"
        className="border-t border-border bg-background/95 backdrop-blur-md shadow-[0_-8px_28px_rgba(15,23,42,0.10)] px-4 sm:px-6 py-3 font-sans-ui"
      >
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg border border-[var(--primary)]/20 bg-[var(--primary)]/8 text-[var(--primary)] dark:text-[var(--primary)] flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
              <Cookie className="w-4 h-4" />
            </div>
            <div className="space-y-0.5 min-w-0">
              <div className="text-xs font-semibold text-foreground">
                {t('drawer.cookie.banner_title')}
              </div>
              <p className="text-[11px] sm:text-xs text-text-secondary leading-relaxed">
                {t('drawer.cookie.banner_desc')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
            <Button variant="outline" size="sm" onClick={onOpenHistoryDrawer}>
              {t('drawer.cookie.manage')}
            </Button>
            <Button size="sm" onClick={onAcceptConsent}>
              <Check className="w-3.5 h-3.5" />
              <span>{t('drawer.cookie.accept')}</span>
            </Button>
          </div>
        </div>
      </aside>
    </AnimatedPresence>
  );
};

// ============================================================================
// 2. READER ACCOUNT CREATION & COOKIE-TO-PROFILE MERGE DIALOG (SHADCN DIALOG + TABS)
// ============================================================================
interface ReaderAccountMergeModalProps {
  isOpen: boolean;
  onClose: () => void;
  visitorProfile: VisitorProfile | null;
  pendingLikePost: PostRecord | null;
  pendingReadLaterPost?: PostRecord | null;
  onRegisterReaderAndMerge: (payload: {
    username: string;
    displayName: string;
    password: string;
    pendingLikePostId?: string;
    pendingReadLaterPostId?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onLoginReaderAndMerge: (payload: {
    username: string;
    password: string;
    pendingLikePostId?: string;
    pendingReadLaterPostId?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onLikeWithCookieOnly?: (postId: string) => void;
  onReadLaterWithCookieOnly?: (postId: string) => void;
}

export const ReaderAccountMergeModal: React.FC<ReaderAccountMergeModalProps> = ({
  isOpen,
  onClose,
  visitorProfile,
  pendingLikePost,
  pendingReadLaterPost,
  onRegisterReaderAndMerge,
  onLoginReaderAndMerge,
  onLikeWithCookieOnly,
  onReadLaterWithCookieOnly,
}) => {
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!visitorProfile) return null;

  const readCount = visitorProfile.readingHistory?.length || 0;
  const notesCount = visitorProfile.notes?.length || 0;
  const likedCount = visitorProfile.likedPostIds?.length || 0;
  const totalDwell = (visitorProfile.readingHistory || []).reduce(
    (sum, h) => sum + (h.totalDwellSeconds || 0),
    0
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      if (mode === 'register') {
        const res = await onRegisterReaderAndMerge({
          username: username.trim(),
          displayName: displayName.trim() || username.trim(),
          password,
          pendingLikePostId: pendingLikePost?.id,
          pendingReadLaterPostId: pendingReadLaterPost?.id,
        });
        if (!res.ok) {
          setErrorMsg(res.error || t('app.auth.error_register'));
        } else {
          setUsername('');
          setDisplayName('');
          setPassword('');
          onClose();
        }
      } else {
        const res = await onLoginReaderAndMerge({
          username: username.trim(),
          password,
          pendingLikePostId: pendingLikePost?.id,
          pendingReadLaterPostId: pendingReadLaterPost?.id,
        });
        if (!res.ok) {
          setErrorMsg(res.error || t('app.auth.error_login'));
        } else {
          setUsername('');
          setPassword('');
          onClose();
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg p-0">
        <DialogHeader>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--primary)] dark:text-[var(--primary)]">
            <Link2 className="w-3.5 h-3.5" />
            <span>{t('drawer.account.guest_title')}</span>
          </div>
          <DialogTitle>
            {pendingLikePost
              ? t('modal.auth.like_title')
              : pendingReadLaterPost
              ? t('modal.auth.bookmark_title')
              : t('modal.auth.general_title')}
          </DialogTitle>
          <DialogDescription>{t('modal.auth.subtitle')}</DialogDescription>
        </DialogHeader>

        <div className="p-5 space-y-4 max-h-[78vh] overflow-y-auto">
          {pendingLikePost && (
            <div className="p-3.5 rounded-lg border border-[var(--primary)]/25 bg-[var(--primary)]/6 dark:bg-[var(--primary)]/10 flex items-start gap-3">
              <Heart className="w-4 h-4 text-[var(--primary)] dark:text-[var(--primary)] fill-current shrink-0 mt-0.5" />
              <div className="text-xs font-semibold text-foreground">
                {toPersianDigits(pendingLikePost.title)}
              </div>
            </div>
          )}

          {pendingReadLaterPost && (
            <div className="p-3.5 rounded-lg border border-[var(--tertiary)]/30 bg-[var(--tertiary)]/8 flex items-start gap-3">
              <Bookmark className="w-4 h-4 text-[var(--tertiary)] dark:text-[var(--on-tertiary-container)] fill-current shrink-0 mt-0.5" />
              <div className="text-xs font-semibold text-foreground">
                {toPersianDigits(pendingReadLaterPost.title)}
              </div>
            </div>
          )}

          {/* Library Merge Summary */}
          <div className="p-3.5 rounded-lg border border-border bg-surface/60 space-y-2.5">
            <div className="text-xs font-semibold text-foreground">
              {t('modal.auth.merge_summary_label')}
            </div>

            <div className="grid grid-cols-4 gap-2 text-center text-[11px]">
              <div className="p-2 rounded-md bg-card border border-border">
                <div className="font-bold text-foreground tabular-nums">
                  {toPersianDigits(readCount)}
                </div>
                <div className="text-[10px] text-muted-foreground">{t('drawer.stat.read')}</div>
              </div>
              <div className="p-2 rounded-md bg-card border border-border">
                <div className="font-bold text-[var(--primary)] dark:text-[var(--primary)] tabular-nums">
                  {toPersianDigits(notesCount)}
                </div>
                <div className="text-[10px] text-muted-foreground">{t('drawer.stat.notes')}</div>
              </div>
              <div className="p-2 rounded-md bg-card border border-border">
                <div className="font-bold text-foreground tabular-nums">
                  {toPersianDigits(likedCount)}
                </div>
                <div className="text-[10px] text-muted-foreground">{t('drawer.stat.liked')}</div>
              </div>
              <div className="p-2 rounded-md bg-card border border-border">
                <div className="font-bold text-foreground tabular-nums truncate">
                  {t('common.minutes_short', {
                    min: Math.max(1, Math.round(totalDwell / 60)),
                  })}
                </div>
                <div className="text-[10px] text-muted-foreground">{t('drawer.stat.time')}</div>
              </div>
            </div>
          </div>

          <Tabs
            value={mode}
            onValueChange={(v) => {
              setMode(v as 'register' | 'login');
              setErrorMsg(null);
            }}
          >
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="register">
                <UserPlus className="w-3.5 h-3.5" />
                <span>{t('modal.auth.tab_register')}</span>
              </TabsTrigger>
              <TabsTrigger value="login">
                <LogIn className="w-3.5 h-3.5" />
                <span>{t('modal.auth.tab_login')}</span>
              </TabsTrigger>
            </TabsList>
          </Tabs>

          {errorMsg && (
            <div className="p-3 rounded-lg border border-destructive/35 bg-destructive/10 text-destructive dark:text-[var(--error)] text-xs">
              {toPersianDigits(errorMsg)}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="reader-auth-username">{t('modal.auth.username')}</Label>
              <Input
                id="reader-auth-username"
                dir="ltr"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="kaveh_reader"
              />
            </div>

            {mode === 'register' && (
              <div className="space-y-1.5">
                <Label htmlFor="reader-auth-displayname">{t('modal.auth.display_name')}</Label>
                <Input
                  id="reader-auth-displayname"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder={t('modal.auth.display_name_placeholder')}
                />
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="reader-auth-password">{t('modal.auth.password')}</Label>
              <Input
                id="reader-auth-password"
                type="password"
                dir="ltr"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
            </div>

            <div className="pt-2 flex flex-col gap-2">
              <Button type="submit" size="lg" disabled={submitting} className="w-full text-xs">
                {mode === 'register' ? (
                  <>
                    <UserPlus className="w-4 h-4" />
                    <span>
                      {submitting ? t('common.saving') : t('modal.auth.submit_register')}
                    </span>
                  </>
                ) : (
                  <>
                    <LogIn className="w-4 h-4" />
                    <span>
                      {submitting ? t('common.loading') : t('modal.auth.submit_login')}
                    </span>
                  </>
                )}
              </Button>

              {pendingLikePost && onLikeWithCookieOnly && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    onLikeWithCookieOnly(pendingLikePost.id);
                    onClose();
                  }}
                  className="w-full"
                >
                  {t('modal.auth.continue_guest')}
                </Button>
              )}

              {pendingReadLaterPost && onReadLaterWithCookieOnly && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    onReadLaterWithCookieOnly(pendingReadLaterPost.id);
                    onClose();
                  }}
                  className="w-full"
                >
                  {t('modal.auth.continue_guest')}
                </Button>
              )}
            </div>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
};

// ============================================================================
// 3. READER PERSONAL LIBRARY DRAWER (SHADCN SHEET + TABS + DROPDOWN + SWITCH)
// ============================================================================
interface ReaderHistoryDrawerProps {
  isOpen: boolean;
  initialTab?: 'history' | 'read-later' | 'notes' | 'liked' | 'preferences';
  onClose: () => void;
  visitorProfile: VisitorProfile | null;
  currentUser: UserRecord | null;
  posts: PostRecord[];
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onUpdatePreferences: (prefs: Partial<VisitorPreferences>) => void;
  onToggleLikePost: (postId: string) => void;
  onToggleReadLaterPost: (postId: string) => void;
  onUpdateReaderNote: (noteId: string, noteText: string) => void;
  onDeleteReaderNote: (noteId: string) => void;
  onOpenAccountMergeModal: () => void;
  onResetProfile: () => void;
  onAcceptConsent: () => void;
  onOpenPost: (postId: string, resume?: boolean) => void;
  onOpenTag: (tagName: string) => void;
}

export const ReaderHistoryDrawer: React.FC<ReaderHistoryDrawerProps> = ({
  isOpen,
  initialTab,
  onClose,
  visitorProfile,
  currentUser,
  posts,
  darkMode,
  onToggleDarkMode,
  onUpdatePreferences,
  onToggleLikePost,
  onToggleReadLaterPost,
  onUpdateReaderNote,
  onDeleteReaderNote,
  onOpenAccountMergeModal,
  onResetProfile,
  onOpenPost,
  onOpenTag,
}) => {
  const [activeTab, setActiveTab] = useState<
    'history' | 'read-later' | 'notes' | 'liked' | 'preferences'
  >(initialTab || 'history');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteText, setEditingNoteText] = useState('');

  useEffect(() => {
    if (isOpen && initialTab) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  const allHistoryItems = (visitorProfile?.readingHistory || [])
    .map((entry) => {
      const post = posts.find((p) => p.id === entry.postId);
      return post ? { entry, post } : null;
    })
    .filter((x): x is { entry: NonNullable<typeof x>['entry']; post: PostRecord } => Boolean(x));

  const historyItems = allHistoryItems.filter((item) => item.entry.viewCount > 0);
  const likedItems = allHistoryItems.filter((item) => item.entry.isLiked);
  const readLaterItems = allHistoryItems.filter(
    (item) =>
      Boolean(item.entry.isReadLater) ||
      Boolean(visitorProfile?.readLaterPostIds?.includes(item.post.id))
  );
  const notesList = visitorProfile?.notes || [];

  const historyPagination = useLoadMore(historyItems, 15, {
    getItemKey: (item) => item.entry.postId,
  });
  const readLaterPagination = useLoadMore(readLaterItems, 15, {
    getItemKey: (item) => item.entry.postId,
  });
  const notesPagination = useLoadMore(notesList, 15, {
    getItemKey: (note) => note.id,
  });
  const likedPagination = useLoadMore(likedItems, 15, {
    getItemKey: (item) => item.entry.postId,
  });

  if (!visitorProfile) return null;

  const sortedAffinityTags = Object.entries(visitorProfile.tagAffinity || {})
    .map(([tag, score]) => ({ tag, score: Number(score) }))
    .filter((tg) => tg.score > 0)
    .sort((a, b) => b.score - a.score);

  const totalDwellSeconds = historyItems.reduce(
    (acc, item) => acc + (item.entry.totalDwellSeconds || 0),
    0
  );

  const formatDurationFa = (seconds: number): string => {
    if (seconds < 60) return t('common.seconds_short', { sec: seconds });
    const mins = Math.floor(seconds / 60);
    return t('common.minutes_short', { min: mins });
  };

  const linkedDisplayName =
    currentUser?.displayName || visitorProfile.linkedDisplayName || null;

  return (
    <Sheet open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="left" className="p-0 flex flex-col justify-between overflow-hidden">
        {/* Top Header */}
        <div className="border-b border-border bg-surface/90 shrink-0">
          <SheetHeader className="border-b-0 bg-transparent pb-2">
            <div className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[var(--primary)] dark:text-[var(--primary)]" />
              <SheetTitle>{t('drawer.title')}</SheetTitle>
            </div>
            <SheetDescription>{t('drawer.subtitle')}</SheetDescription>
          </SheetHeader>

          <div className="px-5 pb-4 space-y-3">
            {/* Account Sync Banner */}
            <div className="p-3 rounded-lg border border-border bg-card flex items-center justify-between gap-2 text-xs">
              {linkedDisplayName ? (
                <div className="flex items-center gap-1.5 text-[11px] text-[var(--primary)] dark:text-[var(--primary)] font-medium">
                  <Link2 className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {t('drawer.account.logged_in_as')}: <strong>{linkedDisplayName}</strong>
                  </span>
                </div>
              ) : (
                <>
                  <span className="text-[11px] text-text-secondary">
                    {t('drawer.account.guest_title')}
                  </span>
                  <Button
                    variant="subtlePrimary"
                    size="xs"
                    onClick={() => {
                      onClose();
                      onOpenAccountMergeModal();
                    }}
                  >
                    <UserPlus className="w-3 h-3" />
                    <span>{t('drawer.account.login_cta')}</span>
                  </Button>
                </>
              )}
            </div>

            {/* Quick Stats Row */}
            <div className="grid grid-cols-4 gap-1.5 text-center">
              <div className="p-2 rounded-md border border-border bg-card">
                <div className="text-sm font-bold text-foreground tabular-nums">
                  {toPersianDigits(historyItems.length)}
                </div>
                <div className="text-[10px] text-muted-foreground">{t('drawer.stat.read')}</div>
              </div>
              <div className="p-2 rounded-md border border-border bg-card">
                <div className="text-sm font-bold text-[var(--primary)] dark:text-[var(--primary)] tabular-nums">
                  {toPersianDigits(notesList.length)}
                </div>
                <div className="text-[10px] text-muted-foreground">{t('drawer.stat.notes')}</div>
              </div>
              <div className="p-2 rounded-md border border-border bg-card">
                <div className="text-sm font-bold text-[var(--primary)] dark:text-[var(--primary)] tabular-nums">
                  {toPersianDigits(likedItems.length)}
                </div>
                <div className="text-[10px] text-muted-foreground">{t('drawer.stat.liked')}</div>
              </div>
              <div className="p-2 rounded-md border border-border bg-card">
                <div className="text-xs font-bold text-foreground tabular-nums truncate">
                  {formatDurationFa(totalDwellSeconds)}
                </div>
                <div className="text-[10px] text-muted-foreground">{t('drawer.stat.time')}</div>
              </div>
            </div>

            {/* Radix Segmented Tab Switcher */}
            <Tabs
              value={activeTab}
              onValueChange={(v) => setActiveTab(v as typeof activeTab)}
              className="w-full"
            >
              <TabsList className="grid w-full grid-cols-5 h-auto">
                <TabsTrigger value="history" className="text-[10px] px-1 py-2 whitespace-normal leading-tight">
                  {t('drawer.tab.history', { count: historyItems.length })}
                </TabsTrigger>
                <TabsTrigger value="read-later" className="text-[10px] px-1 py-2 whitespace-normal leading-tight">
                  {t('drawer.tab.continue', { count: readLaterItems.length })}
                </TabsTrigger>
                <TabsTrigger value="notes" className="text-[10px] px-1 py-2 whitespace-normal leading-tight">
                  {t('drawer.tab.notes', { count: notesList.length })}
                </TabsTrigger>
                <TabsTrigger value="liked" className="text-[10px] px-1 py-2 whitespace-normal leading-tight">
                  {t('drawer.tab.liked', { count: likedItems.length })}
                </TabsTrigger>
                <TabsTrigger value="preferences" className="text-[10px] px-1 py-2 whitespace-normal leading-tight">
                  {t('drawer.tab.settings')}
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {sortedAffinityTags.length > 0 && (
            <div className="space-y-2 pb-4 border-b border-border">
              <div className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[var(--primary)] dark:text-[var(--primary)]" />
                <span>{t('drawer.affinity.title')}</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {sortedAffinityTags.slice(0, 6).map((item) => (
                  <Button
                    key={item.tag}
                    variant="secondary"
                    size="xs"
                    onClick={() => {
                      onClose();
                      onOpenTag(item.tag);
                    }}
                  >
                    <Hash className="w-3 h-3 text-[var(--primary)] dark:text-[var(--primary)]" />
                    <span>{item.tag}</span>
                  </Button>
                ))}
              </div>
            </div>
          )}

          <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as typeof activeTab)}>
            {/* TAB 1: READING HISTORY */}
            <TabsContent value="history" className="space-y-3 mt-0">
              {historyItems.length === 0 ? (
                <div className="py-12 text-center space-y-2 text-xs text-muted-foreground">
                  <BookOpen className="w-6 h-6 mx-auto opacity-60" />
                  <p>{t('drawer.empty.history')}</p>
                </div>
              ) : (
                historyPagination.visibleItems.map(({ entry, post }) => {
                  const resumePct = entry.lastScrollPct || entry.maxScrollPct || 0;
                  const isReadLater =
                    Boolean(entry.isReadLater) ||
                    Boolean(visitorProfile.readLaterPostIds?.includes(post.id));
                  return (
                    <div
                      key={post.id}
                      className="p-3.5 rounded-lg border border-border bg-card hover:border-[var(--primary)]/45 dark:hover:border-[var(--primary)]/45 transition-colors space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenPost(post.id, resumePct >= 5 && resumePct < 95);
                          }}
                          className="text-right font-serif-display font-bold text-sm text-foreground hover:text-[var(--primary)] dark:hover:text-[var(--primary)] leading-snug cursor-pointer"
                        >
                          {toPersianDigits(post.title)}
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          <Button
                            variant={isReadLater ? 'amber' : 'outline'}
                            size="iconSm"
                            onClick={() => onToggleReadLaterPost(post.id)}
                            aria-label={t('post.action.read_later')}
                          >
                            <Bookmark className={`w-3.5 h-3.5 ${isReadLater ? 'fill-current' : ''}`} />
                          </Button>
                          <Button
                            variant={entry.isLiked ? 'subtlePrimary' : 'outline'}
                            size="iconSm"
                            onClick={() => onToggleLikePost(post.id)}
                            aria-label={t('post.action.like')}
                          >
                            <Heart className={`w-3.5 h-3.5 ${entry.isLiked ? 'fill-current' : ''}`} />
                          </Button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>{formatDurationFa(entry.totalDwellSeconds)}</span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {t('posts.section.reading_progress', { percent: entry.maxScrollPct })}
                        </span>
                      </div>

                      <div className="w-full h-1.5 rounded-full bg-surface-alt overflow-hidden">
                        <div
                          style={{ width: `${Math.max(5, entry.maxScrollPct)}%` }}
                          className="h-full bg-[var(--primary)] dark:bg-[var(--primary)]"
                        />
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1">
                        <span>{formatDateShort(entry.lastReadAt)}</span>
                        <Button
                          size="xs"
                          onClick={() => {
                            onClose();
                            onOpenPost(post.id, true);
                          }}
                        >
                          <PlayCircle className="w-3.5 h-3.5" />
                          <span>{t('drawer.action.resume', { percent: resumePct })}</span>
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
              <LoadMoreButton
                hasMore={historyPagination.hasMore}
                remaining={historyPagination.remaining}
                onClick={historyPagination.loadMore}
                className="pt-2"
              />
            </TabsContent>

            {/* TAB 2: READ LATER QUEUE */}
            <TabsContent value="read-later" className="space-y-3 mt-0">
              {readLaterItems.length === 0 ? (
                <div className="py-12 text-center space-y-2 text-xs text-muted-foreground">
                  <Bookmark className="w-6 h-6 mx-auto opacity-60" />
                  <p>{t('drawer.empty.continue')}</p>
                </div>
              ) : (
                readLaterPagination.visibleItems.map(({ entry, post }) => {
                  const resumePct = entry.lastScrollPct || entry.maxScrollPct || 0;
                  return (
                    <div
                      key={`rl-${post.id}`}
                      className="p-3.5 rounded-lg border border-border bg-card space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenPost(post.id, resumePct >= 5 && resumePct < 95);
                          }}
                          className="text-right font-serif-display font-bold text-sm text-foreground hover:text-[var(--primary)] dark:hover:text-[var(--primary)] leading-snug cursor-pointer"
                        >
                          {toPersianDigits(post.title)}
                        </button>

                        <Button
                          variant="amber"
                          size="iconSm"
                          onClick={() => onToggleReadLaterPost(post.id)}
                          title={t('drawer.action.remove_bookmark')}
                          aria-label={t('drawer.action.remove_bookmark')}
                        >
                          <Bookmark className="w-3.5 h-3.5 fill-current" />
                        </Button>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1">
                        <span>{formatDateShort(entry.readLaterAddedAt || entry.lastReadAt)}</span>
                        <Button
                          size="xs"
                          onClick={() => {
                            onClose();
                            onOpenPost(post.id, resumePct >= 5 && resumePct < 95);
                          }}
                        >
                          <PlayCircle className="w-3.5 h-3.5" />
                          <span>
                            {resumePct >= 5 && resumePct < 95
                              ? t('drawer.action.resume', { percent: resumePct })
                              : t('posts.card.read_more')}
                          </span>
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
              <LoadMoreButton
                hasMore={readLaterPagination.hasMore}
                remaining={readLaterPagination.remaining}
                onClick={readLaterPagination.loadMore}
                className="pt-2"
              />
            </TabsContent>

            {/* TAB 3: READER HIGHLIGHTS & NOTES */}
            <TabsContent value="notes" className="space-y-3 mt-0">
              {notesList.length > 0 && (
                <div className="flex items-center justify-between pb-2.5 border-b border-border">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <Highlighter className="w-3.5 h-3.5 text-[var(--tertiary)] dark:text-[var(--tertiary)]" />
                    <span>{t('drawer.tab.notes', { count: notesList.length })}</span>
                  </div>

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" size="xs">
                        <MoreHorizontal className="w-3.5 h-3.5 text-[var(--primary)] dark:text-[var(--primary)]" />
                        <span>{t('reader.notes.export_dropdown')}</span>
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-52">
                      <DropdownMenuItem
                        onClick={() =>
                          exportNotesToPdf({
                            postTitle: t('drawer.notes.export_title_all'),
                            notes: notesList,
                          })
                        }
                      >
                        <Printer className="w-3.5 h-3.5 text-[var(--primary)] dark:text-[var(--primary)] shrink-0" />
                        <span>{t('reader.notes.export_pdf')}</span>
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() =>
                          exportNotesToMarkdown({
                            postTitle: t('drawer.notes.export_title_all'),
                            notes: notesList,
                          })
                        }
                      >
                        <FileText className="w-3.5 h-3.5 text-[var(--tertiary)] dark:text-[var(--tertiary)] shrink-0" />
                        <span>{t('reader.notes.export_markdown')}</span>
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              )}

              {notesList.length === 0 ? (
                <div className="py-12 text-center space-y-2 text-xs text-muted-foreground">
                  <Highlighter className="w-6 h-6 mx-auto opacity-60" />
                  <p>{t('drawer.empty.notes')}</p>
                </div>
              ) : (
                notesPagination.visibleItems.map((note) => {
                  const post = posts.find((p) => p.id === note.postId);
                  const isEditing = editingNoteId === note.id;
                  return (
                    <div
                      key={note.id}
                      className="p-3.5 rounded-lg border border-border bg-card space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenPost(note.postId);
                          }}
                          className="text-right text-xs font-serif-display font-bold text-[var(--primary)] dark:text-[var(--primary)] hover:underline leading-snug cursor-pointer"
                        >
                          {toPersianDigits(
                            post?.title || note.postTitle || t('app.new_post.default_type')
                          )}
                        </button>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <Button
                            variant="ghost"
                            size="iconSm"
                            onClick={() => {
                              setEditingNoteId(isEditing ? null : note.id);
                              setEditingNoteText(note.noteText || '');
                            }}
                            title={t('reader.note.edit')}
                            aria-label={t('reader.note.edit')}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="iconSm"
                            onClick={() => onDeleteReaderNote(note.id)}
                            className="hover:text-destructive"
                            title={t('reader.note.delete')}
                            aria-label={t('reader.note.delete')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                variant="ghost"
                                size="iconSm"
                                title={t('reader.notes.more_options')}
                                aria-label={t('reader.notes.more_options')}
                              >
                                <MoreVertical className="w-3.5 h-3.5" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="start" className="w-48">
                              <DropdownMenuItem
                                onClick={() =>
                                  exportNotesToPdf({
                                    postTitle:
                                      post?.title ||
                                      note.postTitle ||
                                      t('drawer.notes.export_title_single'),
                                    notes: [note],
                                  })
                                }
                              >
                                <Printer className="w-3.5 h-3.5 text-[var(--primary)] dark:text-[var(--primary)] shrink-0" />
                                <span>{t('reader.notes.export_single_pdf')}</span>
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() =>
                                  exportNotesToMarkdown({
                                    postTitle:
                                      post?.title ||
                                      note.postTitle ||
                                      t('drawer.notes.export_title_single'),
                                    notes: [note],
                                  })
                                }
                              >
                                <FileText className="w-3.5 h-3.5 text-[var(--tertiary)] dark:text-[var(--tertiary)] shrink-0" />
                                <span>{t('reader.notes.export_single_markdown')}</span>
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </div>

                      <blockquote className="p-2.5 rounded-md border border-[var(--tertiary)]/25 bg-[var(--tertiary)]/10 text-xs text-foreground leading-relaxed">
                        «{toPersianDigits(note.selectedText)}»
                      </blockquote>

                      {isEditing ? (
                        <div className="space-y-2 pt-1">
                          <Textarea
                            rows={3}
                            value={editingNoteText}
                            onChange={(e) => setEditingNoteText(e.target.value)}
                            placeholder={t('reader.selection.note_placeholder')}
                          />
                          <div className="flex items-center justify-end gap-2">
                            <Button
                              variant="ghost"
                              size="xs"
                              onClick={() => setEditingNoteId(null)}
                            >
                              {t('common.cancel')}
                            </Button>
                            <Button
                              size="xs"
                              onClick={() => {
                                onUpdateReaderNote(note.id, editingNoteText);
                                setEditingNoteId(null);
                              }}
                            >
                              {t('reader.selection.save_note')}
                            </Button>
                          </div>
                        </div>
                      ) : note.noteText ? (
                        <div className="p-2.5 rounded-md bg-surface/70 border border-border text-xs text-text-secondary space-y-1">
                          <div className="flex items-center gap-1 text-[10px] font-semibold text-[var(--primary)] dark:text-[var(--primary)]">
                            <MessageSquareText className="w-3 h-3" />
                            <span>{t('reader.note.hover_label')}:</span>
                          </div>
                          <p className="leading-relaxed whitespace-pre-wrap text-foreground">
                            {toPersianDigits(note.noteText)}
                          </p>
                        </div>
                      ) : (
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => {
                            setEditingNoteId(note.id);
                            setEditingNoteText('');
                          }}
                          className="text-muted-foreground hover:text-[var(--primary)] px-1"
                        >
                          <MessageSquareText className="w-3 h-3" />
                          <span>+ {t('reader.selection.add_note')}</span>
                        </Button>
                      )}

                      <div className="flex items-center justify-between text-[10px] text-muted-foreground pt-0.5">
                        <span>{formatDateTime(note.createdAt)}</span>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenPost(note.postId);
                          }}
                          className="text-[var(--primary)] dark:text-[var(--primary)] font-medium inline-flex items-center gap-1 hover:underline cursor-pointer"
                        >
                          <span>{t('posts.card.read_more')}</span>
                          <ArrowLeft className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
              <LoadMoreButton
                hasMore={notesPagination.hasMore}
                remaining={notesPagination.remaining}
                onClick={notesPagination.loadMore}
                className="pt-2"
              />
            </TabsContent>

            {/* TAB 4: LIKED MONOGRAPHS */}
            <TabsContent value="liked" className="space-y-3 mt-0">
              {likedItems.length === 0 ? (
                <div className="py-12 text-center space-y-2 text-xs text-muted-foreground">
                  <Heart className="w-6 h-6 mx-auto opacity-60" />
                  <p>{t('drawer.empty.liked')}</p>
                </div>
              ) : (
                likedPagination.visibleItems.map(({ entry, post }) => (
                  <div
                    key={post.id}
                    className="p-3.5 rounded-lg border border-border bg-card space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenPost(post.id);
                        }}
                        className="text-right font-serif-display font-bold text-sm text-foreground hover:text-[var(--primary)] dark:hover:text-[var(--primary)] leading-snug cursor-pointer"
                      >
                        {toPersianDigits(post.title)}
                      </button>
                      <Button
                        variant="subtlePrimary"
                        size="iconSm"
                        onClick={() => onToggleLikePost(post.id)}
                        title={t('common.delete')}
                        aria-label={t('common.delete')}
                      >
                        <Heart className="w-3.5 h-3.5 fill-current" />
                      </Button>
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {formatDurationFa(entry.totalDwellSeconds)} ·{' '}
                      {t('posts.section.reading_progress', { percent: entry.maxScrollPct })}
                    </div>
                  </div>
                ))
              )}
              <LoadMoreButton
                hasMore={likedPagination.hasMore}
                remaining={likedPagination.remaining}
                onClick={likedPagination.loadMore}
                className="pt-2"
              />
            </TabsContent>

            {/* TAB 5: PREFERENCES (WITH SHADCN SWITCHES) */}
            <TabsContent value="preferences" className="space-y-4 mt-0">
              <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <Sliders className="w-3.5 h-3.5 text-[var(--primary)] dark:text-[var(--primary)]" />
                <span>{t('drawer.tab.settings')}</span>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="p-3.5 rounded-lg border border-border bg-card flex items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="font-medium text-foreground">
                      {t('drawer.settings.theme_label')}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {darkMode ? t('app.theme.dark') : t('app.theme.light')}
                    </div>
                  </div>
                  <Switch
                    checked={darkMode}
                    onCheckedChange={() => onToggleDarkMode()}
                    aria-label={t('drawer.settings.theme_label')}
                  />
                </div>

                <div className="p-3.5 rounded-lg border border-border bg-card flex items-center justify-between gap-3">
                  <div className="font-medium text-foreground">
                    {t('tags.detail.text_direction')}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const nextDir: TextDirection =
                        visitorProfile.preferences?.readerDirection === 'LTR' ? 'RTL' : 'LTR';
                      onUpdatePreferences({ readerDirection: nextDir });
                    }}
                  >
                    {visitorProfile.preferences?.readerDirection === 'LTR'
                      ? t('reader.direction_ltr')
                      : t('reader.direction_rtl')}
                  </Button>
                </div>

                <div className="p-3.5 rounded-lg border border-border bg-card flex items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="font-medium text-foreground">{t('reader.justify_on')}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {(visitorProfile.preferences?.readerJustify ?? true)
                        ? t('common.active')
                        : t('common.inactive')}
                    </div>
                  </div>
                  <Switch
                    checked={visitorProfile.preferences?.readerJustify ?? true}
                    onCheckedChange={(checked) => onUpdatePreferences({ readerJustify: checked })}
                    aria-label={t('reader.justify_on')}
                  />
                </div>
              </div>
            </TabsContent>
          </Tabs>
        </div>

        {/* Footer Reset Action with AlertDialog confirmation */}
        <Separator />
        <div className="p-4 bg-surface/70 flex items-center justify-between gap-2 text-xs shrink-0">
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-destructive">
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t('drawer.action.clear_history')}</span>
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t('app.footer.reset_confirm_title')}</AlertDialogTitle>
                <AlertDialogDescription>
                  {t('app.footer.reset_confirm_desc')}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
                <AlertDialogAction onClick={onResetProfile}>
                  {t('app.footer.reset_confirm_btn')}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>

          <Button variant="secondary" size="sm" onClick={onClose}>
            {t('common.close')}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
};
