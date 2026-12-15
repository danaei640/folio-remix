import React from 'react';
import { Moon, Sun, MonitorSmartphone, Keyboard, Menu, Search } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '../components/ui/tooltip';
import type { WorkspaceController } from '../logic/controllers/useWorkspaceController';
import { t } from '../lib/i18n';

export interface HeaderBarProps {
  state: WorkspaceController['state'];
  actions: WorkspaceController['actions'];
}

/**
 * LAYER 3 (UI) — PURE PRESENTATIONAL TOP EDITORIAL HEADER
 * Consumes WorkspaceController state & actions with zero domain/transport coupling.
 */
export const HeaderBar: React.FC<HeaderBarProps> = ({ state, actions }) => {
  const { route, currentUser, canAccessEditor, canAccessAdmin, offlineModeActive, darkMode } =
    state;

  return (
    <header className="flex items-center justify-between gap-3 sm:gap-8 px-4 sm:px-6 h-[64px] border-b border-border bg-background/95 backdrop-blur-sm sticky top-0 z-30">
      {/* Zone 1: Mobile Menu Trigger + Editorial Wordmark */}
      <div className="flex items-center gap-2 shrink-0">
        <Button
          variant="outline"
          size="icon"
          onClick={() => actions.setMobileMenuOpen(true)}
          aria-label={t('app.nav.menu_open')}
          className="md:hidden shrink-0"
        >
          <Menu className="w-4 h-4" />
        </Button>
        <a
          href="/posts"
          onClick={(e) => {
            e.preventDefault();
            actions.navigate('/posts');
          }}
          className="flex items-center gap-2.5 group whitespace-nowrap shrink-0"
        >
          <img
            src="/logo.svg"
            alt={t('app.brand.name')}
            className="w-8 h-8 shrink-0 transition-transform group-hover:scale-105"
          />
          <span className="text-xl font-serif-display font-black tracking-tight text-foreground whitespace-nowrap">
            {t('app.brand.name')}
          </span>
        </a>
      </div>

      {/* Zone 2: Role-Gated Single-Line Editorial Navigation Links */}
      <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-muted-foreground font-sans-ui">
        <a
          href="/posts"
          onClick={(e) => {
            e.preventDefault();
            actions.navigate('/posts');
          }}
          className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
            route.pathname.startsWith('/posts')
              ? 'text-foreground border-[#1E40AF] dark:border-[#38BDF8] font-semibold'
              : 'border-transparent hover:text-foreground'
          }`}
        >
          {t('app.nav.posts')}
        </a>

        <a
          href="/tags"
          onClick={(e) => {
            e.preventDefault();
            actions.navigate('/tags');
          }}
          className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
            route.pathname.startsWith('/tags')
              ? 'text-foreground border-[#1E40AF] dark:border-[#38BDF8] font-semibold'
              : 'border-transparent hover:text-foreground'
          }`}
        >
          {t('app.nav.tags')}
        </a>

        <a
          href="#"
          onClick={(e) => {
            e.preventDefault();
            actions.openHistoryDrawer();
          }}
          className="py-1 border-b-2 border-transparent hover:text-foreground transition-colors whitespace-nowrap shrink-0"
        >
          {t('app.nav.library')}
        </a>

        {canAccessEditor && (
          <a
            href="/editor"
            onClick={(e) => {
              e.preventDefault();
              actions.navigate('/editor');
            }}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              route.pathname.startsWith('/editor')
                ? 'text-foreground border-[#1E40AF] dark:border-[#38BDF8] font-semibold'
                : 'border-transparent hover:text-foreground'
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
              actions.navigate('/admin/users');
            }}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              route.pathname.startsWith('/admin')
                ? 'text-foreground border-[#1E40AF] dark:border-[#38BDF8] font-semibold'
                : 'border-transparent hover:text-foreground'
            }`}
          >
            {t('app.nav.admin')}
          </a>
        )}
      </nav>

      {/* Zone 3: Command Palette, Theme Toggle & Account Action */}
      <div className="flex items-center gap-2 shrink-0 font-sans-ui">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              onClick={() => actions.setCommandPaletteOpen(true)}
              aria-label={t('palette.trigger_aria')}
            >
              <Search className="w-4 h-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{t('palette.trigger_aria')}</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              onClick={() => actions.setShortcutsModalOpen(true)}
              aria-label={t('shortcuts.btn_aria')}
              className="hidden md:inline-flex"
            >
              <Keyboard className="w-4 h-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{t('shortcuts.btn_aria')}</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              onClick={actions.toggleDarkMode}
              aria-label={darkMode ? t('app.theme.light') : t('app.theme.dark')}
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            {darkMode ? t('app.theme.light') : t('app.theme.dark')}
          </TooltipContent>
        </Tooltip>

        {(canAccessEditor || offlineModeActive) && (
          <Button
            variant={offlineModeActive ? 'amber' : 'outline'}
            size="sm"
            onClick={() => actions.setTauriModalOpen(true)}
            className="hidden sm:inline-flex"
          >
            <MonitorSmartphone className="w-3.5 h-3.5" />
            <span>{offlineModeActive ? t('app.nav.local_mode') : t('app.nav.desktop_app')}</span>
          </Button>
        )}

        {currentUser ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void actions.logout()}
            className="max-w-[128px] sm:max-w-none"
          >
            <span className="truncate">
              {t('app.nav.logout', { name: currentUser.displayName || currentUser.username })}
            </span>
          </Button>
        ) : (
          <Button size="sm" onClick={actions.openAccountMergeModal}>
            {t('app.nav.login_register')}
          </Button>
        )}
      </div>
    </header>
  );
};
