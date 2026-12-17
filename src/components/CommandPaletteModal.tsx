import React, { useEffect, useRef } from 'react';
import {
  Search,
  FileText,
  Hash,
  CornerDownLeft,
  Compass,
  PenSquare,
  Moon,
  Sun,
  BookOpen,
  Share2,
  Keyboard,
  MonitorSmartphone,
  RefreshCw,
  Shield,
} from 'lucide-react';
import type { TagRecord } from '../types/folio';
import { Dialog, DialogContent, DialogTitle } from './ui/dialog';
import type { CommandPaletteItem } from '../lib/commandPaletteEngine';
import { useCommandPaletteController } from '../logic/controllers/useCommandPaletteController';
import { t } from '../lib/i18n';

export interface CommandPaletteModalProps {
  isOpen: boolean;
  onClose: () => void;
  tags: TagRecord[];
  canAccessEditor: boolean;
  canAccessAdmin: boolean;
  offlineModeActive: boolean;
  darkMode: boolean;
  onNavigate: (url: string) => void;
  onCreateNewPost: () => void;
  onOpenLibrary: () => void;
  onOpenGraph: () => void;
  onToggleDarkMode: () => void;
  onOpenShortcuts: () => void;
  onOpenDesktopModal: () => void;
  onOpenTeamSyncModal: () => void;
}

/**
 * Pure UI presentation for the Command Palette modal.
 * All corpus fetching, debounced search, keyboard index state, and command
 * dispatch live in `useCommandPaletteController` (Layer 2 Logic).
 */
export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = (props) => {
  const { isOpen, onClose, darkMode } = props;
  const controller = useCommandPaletteController(props);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 30);
    return () => clearTimeout(focusTimer);
  }, [isOpen]);

  useEffect(() => {
    const activeEl = itemRefs.current[controller.selectedIndex];
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [controller.selectedIndex]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (controller.handleNavigationKey(e.key)) {
      e.preventDefault();
    }
  };

  const renderItemIcon = (item: CommandPaletteItem) => {
    if (item.kind === 'post') {
      return <FileText className="w-4 h-4 shrink-0 text-[var(--primary)]" />;
    }
    if (item.kind === 'tag') {
      return <Hash className="w-4 h-4 shrink-0 text-[var(--on-surface-variant)]" />;
    }
    switch (item.actionId) {
      case 'new_post':
        return <PenSquare className="w-4 h-4 shrink-0 text-[var(--primary)]" />;
      case 'toggle_theme':
        return darkMode ? <Sun className="w-4 h-4 shrink-0" /> : <Moon className="w-4 h-4 shrink-0" />;
      case 'open_library':
        return <BookOpen className="w-4 h-4 shrink-0" />;
      case 'open_graph':
        return <Share2 className="w-4 h-4 shrink-0" />;
      case 'open_shortcuts':
        return <Keyboard className="w-4 h-4 shrink-0" />;
      case 'open_desktop':
        return <MonitorSmartphone className="w-4 h-4 shrink-0" />;
      case 'open_team_sync':
        return <RefreshCw className="w-4 h-4 shrink-0" />;
      case 'nav_admin':
        return <Shield className="w-4 h-4 shrink-0" />;
      default:
        return <Compass className="w-4 h-4 shrink-0" />;
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        hideCloseButton={true}
        className="max-w-xl p-0 overflow-hidden gap-0 top-[20%] translate-y-0 bg-[var(--surface-container-lowest)] dark:bg-[var(--surface-container)]"
      >
        <DialogTitle className="sr-only">{t('palette.trigger_aria')}</DialogTitle>

        {/* Search Input Bar */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--outline-variant)]">
          <Search className="w-4 h-4 text-[var(--primary)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={controller.query}
            onChange={(e) => controller.setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={t('palette.placeholder')}
            aria-label={t('palette.placeholder')}
            className="flex-1 bg-transparent text-sm font-sans-ui text-foreground placeholder:text-[var(--on-surface-variant)] focus:outline-none"
          />
          <kbd
            dir="ltr"
            className="hidden sm:inline-flex items-center px-2 py-0.5 rounded bg-[var(--surface-container)] dark:bg-[var(--surface-container-high)] text-[11px] font-sans-ui text-[var(--on-surface-variant)]"
          >
            ESC
          </kbd>
        </div>

        {/* Grouped Results */}
        <div className="max-h-[55vh] overflow-y-auto p-2 space-y-3">
          {controller.loadingPosts && controller.items.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--text-muted)]">
              {t('common.loading')}
            </div>
          ) : controller.sections.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--text-muted)]">
              {t('palette.empty')}
            </div>
          ) : (
            controller.sections.map((section) => (
              <div key={section.kind} className="space-y-0.5">
                <div className="px-2.5 pt-1 pb-1 text-[11px] font-sans-ui font-semibold uppercase tracking-wider text-[var(--on-surface-variant)]">
                  {section.label}
                </div>
                <div className="space-y-0.5">
                  {section.entries.map(({ item, flatIndex }) => {
                    const isActive = flatIndex === controller.selectedIndex;
                    return (
                      <button
                        key={item.id}
                        ref={(el) => {
                          itemRefs.current[flatIndex] = el;
                        }}
                        type="button"
                        onMouseEnter={() => controller.setSelectedIndex(flatIndex)}
                        onClick={() => controller.executeItem(item)}
                        className={`w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-md text-right font-sans-ui transition-colors duration-150 cursor-pointer ${
                          isActive
                            ? 'bg-[var(--surface-container)] dark:bg-[var(--surface-container-high)] text-foreground'
                            : 'bg-transparent text-foreground hover:bg-[var(--surface-container)] dark:hover:bg-[var(--surface-container-high)]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {renderItemIcon(item)}
                          <div className="min-w-0">
                            <div className="text-xs sm:text-sm font-medium truncate">
                              {item.title}
                            </div>
                            {item.subtitle && (
                              <div className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                                {item.subtitle}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 text-[11px] text-[var(--on-surface-variant)]">
                          {item.meta && (
                            <span className="hidden sm:inline truncate max-w-[120px] uppercase font-medium tracking-wide">
                              {item.meta}
                            </span>
                          )}
                          {item.shortcut && (
                            <kbd
                              dir="ltr"
                              className="px-1.5 py-0.5 rounded bg-[var(--surface-container)] dark:bg-[var(--surface-container-high)] border border-[var(--outline-variant)] text-[10px] font-mono"
                            >
                              {item.shortcut}
                            </kbd>
                          )}
                          {isActive && (
                            <CornerDownLeft className="w-3.5 h-3.5 text-[var(--primary)]" />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer Keyboard Hints */}
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-t border-[var(--outline-variant)] text-[11px] font-sans-ui text-[var(--text-muted)]">
          <div className="flex items-center gap-3">
            <span>{t('palette.hint.navigate')}</span>
            <span aria-hidden="true">·</span>
            <span>{t('palette.hint.select')}</span>
          </div>
          <span>{t('palette.hint.close')}</span>
        </div>
      </DialogContent>
    </Dialog>
  );
};
