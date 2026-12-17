/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  ArrowUp,
  BookOpen,
  Bookmark,
  FileText,
  Tags,
  Heart,
  Sliders,
  Laptop,
  Database,
  ShieldCheck,
  RotateCcw,
  Sun,
  Moon,
  Sparkles,
  Cloud,
  PenTool,
  FolderKanban,
  Users,
  Network,
  Compass,
} from 'lucide-react';
import type { UserRecord, VisitorProfile } from '../types/folio';
import { t, toPersianDigits } from '../lib/i18n';
import { Button } from './ui/button';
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

export interface EditorialFooterProps {
  navigate: (url: string) => void;
  onOpenHistoryDrawer: (tab?: 'history' | 'read-later' | 'notes' | 'liked' | 'preferences') => void;
  onOpenTauriModal: () => void;
  onOpenTeamSyncModal: () => void;
  onOpenAccountModal: () => void;
  onResetProfile?: () => void;
  currentUser: UserRecord | null;
  canAccessEditor: boolean;
  canAccessAdmin: boolean;
  offlineModeActive: boolean;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  visitorProfile: VisitorProfile | null;
}

export const EditorialFooter: React.FC<EditorialFooterProps> = ({
  navigate,
  onOpenHistoryDrawer,
  onOpenTauriModal,
  onOpenTeamSyncModal,
  onOpenAccountModal,
  onResetProfile,
  currentUser,
  canAccessEditor,
  canAccessAdmin,
  offlineModeActive,
  darkMode,
  onToggleDarkMode,
  visitorProfile,
}) => {
  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const readingHistoryCount = visitorProfile?.readingHistory?.length || 0;
  const readLaterCount = visitorProfile?.readLaterPostIds?.length || 0;
  const notesCount = visitorProfile?.notes?.length || 0;
  const likedCount = visitorProfile?.likedPostIds?.length || 0;

  return (
    <footer
      aria-label={t('app.footer.aria_label')}
      className="border-t border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] text-[var(--text-secondary)] font-sans-ui transition-colors duration-200"
    >
      <div className="max-w-6xl mx-auto px-6 sm:px-8 py-12 lg:py-14 space-y-10">
        {/* TOP BRAND & UTILITY ROW */}
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 pb-8 border-b border-[var(--outline-variant)]/80">
          <div className="space-y-2 max-w-xl">
            <div className="flex items-center gap-3">
              <span className="font-serif-display text-2xl font-bold text-white tracking-tight">
                {t('app.brand.name')}
              </span>
              <span className="h-4 w-px bg-white/20" aria-hidden="true" />
              <span className="text-xs font-medium text-[var(--outline-variant)]">
                {t('app.brand.tagline')}
              </span>
            </div>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              {t('app.brand.description')}
            </p>
          </div>

          {/* Clean utility actions (no pulsing dots or pill capsules) */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {(canAccessEditor || offlineModeActive) && (
              <Button
                variant="outline"
                size="sm"
                onClick={onOpenTauriModal}
                title={
                  offlineModeActive
                    ? t('app.footer.local_mode_badge')
                    : t('app.footer.online_mode_badge')
                }
                className="bg-white/5 border-white/15 hover:bg-white/10 hover:border-white/25 text-[var(--outline-variant)] hover:text-white"
              >
                <Database className="w-3.5 h-3.5 text-[var(--primary)]" />
                <span>
                  {offlineModeActive
                    ? t('app.footer.local_mode_badge')
                    : t('app.footer.online_mode_badge')}
                </span>
              </Button>
            )}

            <Button
              variant="outline"
              size="sm"
              onClick={onToggleDarkMode}
              className="bg-white/5 border-white/15 hover:bg-white/10 hover:border-white/25 text-[var(--outline-variant)] hover:text-white"
              title={darkMode ? t('app.theme.light') : t('app.theme.dark')}
              aria-label={darkMode ? t('app.theme.light') : t('app.theme.dark')}
            >
              {darkMode ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-300" />
                  <span>{t('app.theme.light')}</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-[var(--primary)]" />
                  <span>{t('app.theme.dark')}</span>
                </>
              )}
            </Button>
          </div>
        </div>

        {/* FOUR COLUMN NAVIGATION GRID */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10 lg:gap-8">
          {/* Column 1: Monographs & Taxonomy */}
          <div className="space-y-4">
            <h3 className="font-serif-display text-sm font-semibold text-white tracking-wide flex items-center gap-2">
              <Compass className="w-4 h-4 text-[var(--primary)]" />
              {t('app.footer.col_monographs')}
            </h3>
            <ul className="space-y-2 text-xs">
              <li>
                <a
                  href="/posts"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/posts');
                  }}
                  className="hover:text-white transition-colors duration-150 inline-flex items-center gap-2 py-0.5"
                >
                  <FileText className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                  {t('app.footer.all_posts')}
                </a>
              </li>
              <li>
                <a
                  href="/tags"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/tags');
                  }}
                  className="hover:text-white transition-colors duration-150 inline-flex items-center gap-2 py-0.5"
                >
                  <Tags className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                  {t('app.footer.all_tags')}
                </a>
              </li>
              <li>
                <a
                  href="/tags"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/tags');
                  }}
                  className="hover:text-white transition-colors duration-150 inline-flex items-center gap-2 py-0.5"
                >
                  <Network className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                  {t('app.footer.graph_view')}
                </a>
              </li>
              <li>
                <a
                  href="/posts"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/posts');
                  }}
                  className="hover:text-white transition-colors duration-150 inline-flex items-center gap-2 py-0.5"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                  {t('app.footer.featured_posts')}
                </a>
              </li>
            </ul>
          </div>

          {/* Column 2: Personal Library & Reader Desk */}
          <div className="space-y-4">
            <h3 className="font-serif-display text-sm font-semibold text-white tracking-wide flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[var(--primary)]" />
              {t('app.footer.col_library')}
            </h3>
            <ul className="space-y-2 text-xs">
              <li>
                <button
                  type="button"
                  onClick={() => onOpenHistoryDrawer('history')}
                  className="hover:text-white transition-colors duration-150 inline-flex items-center gap-2 py-0.5 text-right w-full cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                  <span className="flex-1">{t('app.footer.reading_history')}</span>
                  {readingHistoryCount > 0 && (
                    <span className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                      {toPersianDigits(readingHistoryCount)}
                    </span>
                  )}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenHistoryDrawer('read-later')}
                  className="hover:text-white transition-colors duration-150 inline-flex items-center gap-2 py-0.5 text-right w-full cursor-pointer"
                >
                  <Bookmark className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                  <span className="flex-1">{t('app.footer.read_later')}</span>
                  {readLaterCount > 0 && (
                    <span className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                      {toPersianDigits(readLaterCount)}
                    </span>
                  )}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenHistoryDrawer('notes')}
                  className="hover:text-white transition-colors duration-150 inline-flex items-center gap-2 py-0.5 text-right w-full cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                  <span className="flex-1">{t('app.footer.my_notes')}</span>
                  {notesCount > 0 && (
                    <span className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                      {toPersianDigits(notesCount)}
                    </span>
                  )}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenHistoryDrawer('liked')}
                  className="hover:text-white transition-colors duration-150 inline-flex items-center gap-2 py-0.5 text-right w-full cursor-pointer"
                >
                  <Heart className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                  <span className="flex-1">{t('app.footer.liked_posts')}</span>
                  {likedCount > 0 && (
                    <span className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                      {toPersianDigits(likedCount)}
                    </span>
                  )}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenHistoryDrawer('preferences')}
                  className="hover:text-white transition-colors duration-150 inline-flex items-center gap-2 py-0.5 text-right w-full cursor-pointer"
                >
                  <Sliders className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                  <span>{t('app.footer.reader_preferences')}</span>
                </button>
              </li>
            </ul>
          </div>

          {/* Column 3: Editorial Studio & Staff */}
          <div className="space-y-4">
            <h3 className="font-serif-display text-sm font-semibold text-white tracking-wide flex items-center gap-2">
              <PenTool className="w-4 h-4 text-[var(--primary)]" />
              {t('app.footer.col_editorial')}
            </h3>
            <ul className="space-y-2 text-xs">
              {canAccessEditor && (
                <>
                  <li>
                    <a
                      href="/editor"
                      onClick={(e) => {
                        e.preventDefault();
                        navigate('/editor');
                      }}
                      className="hover:text-white transition-colors duration-150 inline-flex items-center gap-2 py-0.5"
                    >
                      <PenTool className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                      {t('app.footer.editor_studio')}
                    </a>
                  </li>
                  <li>
                    <a
                      href="/editor/files"
                      onClick={(e) => {
                        e.preventDefault();
                        navigate('/editor/files');
                      }}
                      className="hover:text-white transition-colors duration-150 inline-flex items-center gap-2 py-0.5"
                    >
                      <FolderKanban className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                      {t('app.footer.media_archive')}
                    </a>
                  </li>
                </>
              )}

              {canAccessAdmin && (
                <li>
                  <a
                    href="/admin/users"
                    onClick={(e) => {
                      e.preventDefault();
                      navigate('/admin/users');
                    }}
                    className="hover:text-white transition-colors duration-150 inline-flex items-center gap-2 py-0.5 text-[var(--primary)]"
                  >
                    <Users className="w-3.5 h-3.5 text-[var(--primary)]" />
                    {t('app.footer.admin_panel')}
                  </a>
                </li>
              )}

              {(canAccessEditor || offlineModeActive) && (
                <li>
                  <button
                    type="button"
                    onClick={onOpenTeamSyncModal}
                    className="hover:text-white transition-colors duration-150 inline-flex items-center gap-2 py-0.5 text-right w-full cursor-pointer"
                  >
                    <Cloud className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                    <span>{t('app.footer.team_sync')}</span>
                  </button>
                </li>
              )}

              {!currentUser ? (
                <>
                  <li>
                    <button
                      type="button"
                      onClick={onOpenAccountModal}
                      className="hover:text-white transition-colors duration-150 inline-flex items-center gap-2 py-0.5 text-right w-full cursor-pointer"
                    >
                      <Users className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                      <span>{t('app.footer.login')}</span>
                    </button>
                  </li>
                  <li>
                    <a
                      href="/auth"
                      onClick={(e) => {
                        e.preventDefault();
                        navigate('/auth');
                      }}
                      className="hover:text-white transition-colors duration-150 inline-flex items-center gap-2 py-0.5"
                    >
                      <PenTool className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                      {t('app.nav.staff_login')}
                    </a>
                  </li>
                </>
              ) : (
                <li className="pt-1 text-[11px] text-[var(--text-secondary)]">
                  {currentUser.displayName || currentUser.username} ·{' '}
                  {currentUser.role === 'ADMIN'
                    ? t('app.role.admin')
                    : currentUser.role === 'EDITOR'
                    ? t('app.role.editor')
                    : t('app.role.reader')}
                </li>
              )}
            </ul>
          </div>

          {/* Column 4: Privacy & Reader Utilities */}
          <div className="space-y-4">
            <h3 className="font-serif-display text-sm font-semibold text-white tracking-wide flex items-center gap-2">
              <Laptop className="w-4 h-4 text-[var(--primary)]" />
              {t('app.footer.col_platform')}
            </h3>
            <ul className="space-y-2 text-xs">
              <li>
                <button
                  type="button"
                  onClick={onOpenTauriModal}
                  className="hover:text-white transition-colors duration-150 inline-flex items-center gap-2 py-0.5 text-right w-full cursor-pointer"
                >
                  <Laptop className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                  <span>{t('app.footer.desktop_export')}</span>
                </button>
              </li>
              <li className="inline-flex items-center gap-2 py-0.5 text-[var(--text-secondary)]">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>{t('app.footer.privacy_shield')}</span>
              </li>
              {onResetProfile && (
                <li>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <button
                        type="button"
                        className="hover:text-amber-400 transition-colors duration-150 inline-flex items-center gap-2 py-0.5 text-right w-full text-[var(--text-secondary)] cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{t('app.footer.reset_cache')}</span>
                      </button>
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
                </li>
              )}
            </ul>
          </div>
        </div>

        {/* BOTTOM BAR & COLOPHON */}
        <div className="pt-8 border-t border-[var(--outline-variant)]/80 flex flex-col md:flex-row items-center justify-between gap-4 text-[11px] text-[var(--text-muted)]">
          <div className="space-y-1 text-center md:text-right">
            <div>
              {t('app.brand.name')} — {t('app.footer.colophon_rights')}{' '}
              <span className="text-[var(--text-secondary)]">{t('app.footer.colophon_license')}</span>
            </div>
            <div>{t('app.footer.typography_credit')}</div>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={scrollToTop}
            className="bg-white/5 hover:bg-white/10 border-white/15 hover:border-white/25 text-[var(--outline-variant)] hover:text-white group"
            title={t('app.footer.back_to_top')}
          >
            <span>{t('app.footer.back_to_top')}</span>
            <ArrowUp className="w-3.5 h-3.5 group-hover:-translate-y-0.5 transition-transform" />
          </Button>
        </div>
      </div>
    </footer>
  );
};
