import React from 'react';
import { MonitorSmartphone } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '../components/ui/sheet';
import type { WorkspaceController } from '../logic/controllers/useWorkspaceController';
import { t } from '../lib/i18n';

export interface MobileNavSheetProps {
  state: WorkspaceController['state'];
  actions: WorkspaceController['actions'];
}

/**
 * LAYER 3 (UI) — PURE PRESENTATIONAL MOBILE NAVIGATION SHEET
 */
export const MobileNavSheet: React.FC<MobileNavSheetProps> = ({ state, actions }) => {
  const { route, canAccessEditor, canAccessAdmin, offlineModeActive, modals } = state;

  return (
    <Sheet open={modals.mobileMenuOpen} onOpenChange={actions.setMobileMenuOpen}>
      <SheetContent side="right" className="w-72 max-w-[82vw] p-0">
        <SheetHeader>
          <SheetTitle>{t('app.nav.menu_title')}</SheetTitle>
        </SheetHeader>
        <nav className="flex flex-col gap-1 p-4 font-sans-ui text-sm">
          <a
            href="/posts"
            onClick={(e) => {
              e.preventDefault();
              actions.setMobileMenuOpen(false);
              actions.navigate('/posts');
            }}
            className={`px-3 py-2.5 rounded-lg transition-colors ${
              route.pathname.startsWith('/posts')
                ? 'bg-[var(--primary)]/10 text-[var(--primary)] dark:bg-[var(--primary)]/15 dark:text-[var(--primary)] font-semibold'
                : 'text-foreground hover:bg-surface-alt'
            }`}
          >
            {t('app.nav.posts')}
          </a>
          <a
            href="/tags"
            onClick={(e) => {
              e.preventDefault();
              actions.setMobileMenuOpen(false);
              actions.navigate('/tags');
            }}
            className={`px-3 py-2.5 rounded-lg transition-colors ${
              route.pathname.startsWith('/tags')
                ? 'bg-[var(--primary)]/10 text-[var(--primary)] dark:bg-[var(--primary)]/15 dark:text-[var(--primary)] font-semibold'
                : 'text-foreground hover:bg-surface-alt'
            }`}
          >
            {t('app.nav.tags')}
          </a>
          <button
            type="button"
            onClick={() => {
              actions.setMobileMenuOpen(false);
              actions.openHistoryDrawer();
            }}
            className="px-3 py-2.5 rounded-lg text-right text-foreground hover:bg-surface-alt transition-colors cursor-pointer"
          >
            {t('app.nav.library')}
          </button>
          {canAccessEditor && (
            <a
              href="/editor"
              onClick={(e) => {
                e.preventDefault();
                actions.setMobileMenuOpen(false);
                actions.navigate('/editor');
              }}
              className={`px-3 py-2.5 rounded-lg transition-colors ${
                route.pathname.startsWith('/editor')
                  ? 'bg-[var(--primary)]/10 text-[var(--primary)] dark:bg-[var(--primary)]/15 dark:text-[var(--primary)] font-semibold'
                  : 'text-foreground hover:bg-surface-alt'
              }`}
            >
              {t('app.nav.editor')}
            </a>
          )}
          {canAccessAdmin && (
            <a
              href="/admin/users"
              onClick={(e) => {
                e.preventDefault();
                actions.setMobileMenuOpen(false);
                actions.navigate('/admin/users');
              }}
              className={`px-3 py-2.5 rounded-lg transition-colors ${
                route.pathname.startsWith('/admin')
                  ? 'bg-[var(--primary)]/10 text-[var(--primary)] dark:bg-[var(--primary)]/15 dark:text-[var(--primary)] font-semibold'
                  : 'text-foreground hover:bg-surface-alt'
              }`}
            >
              {t('app.nav.admin')}
            </a>
          )}
          {(canAccessEditor || offlineModeActive) && (
            <button
              type="button"
              onClick={() => {
                actions.setMobileMenuOpen(false);
                actions.setTauriModalOpen(true);
              }}
              className="mt-2 pt-3 border-t border-border px-3 py-2.5 rounded-lg text-right text-foreground hover:bg-surface-alt transition-colors inline-flex items-center gap-2 cursor-pointer"
            >
              <MonitorSmartphone className="w-4 h-4 shrink-0" />
              <span>
                {offlineModeActive ? t('app.nav.local_mode') : t('app.nav.desktop_app')}
              </span>
            </button>
          )}
        </nav>
      </SheetContent>
    </Sheet>
  );
};
