import React, { useEffect, useState } from 'react';
import {
  Check,
  Keyboard,
  Loader2,
  LogIn,
  LogOut,
  Monitor,
  Moon,
  MoreHorizontal,
  Sun,
  UserRound,
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '../../components/ui/dropdown-menu';
import { resolveAuthMenuModel } from './headerLogic';
import type {
  HeaderAuthState,
  HeaderLabels,
  HeaderMoreMenuItem,
  HeaderNavItem,
  HeaderThemeMode,
} from './types';

export interface HeaderMoreMenuProps {
  /** Primary nav items rendered inside the menu on narrow viewports (< 768px), or always when tier-2 rail is hidden. */
  navItems: readonly HeaderNavItem[];
  /** When true (e.g. reading mode), keeps navigation items visible inside the More menu on desktop too. */
  showNavItemsOnDesktop?: boolean;
  auth: HeaderAuthState;
  onLogin?: () => void;
  onLogout?: () => void;
  themeMode: HeaderThemeMode;
  onThemeModeChange: (mode: HeaderThemeMode) => void;
  onOpenShortcuts?: () => void;
  extraMenuItems?: readonly HeaderMoreMenuItem[];
  dir?: 'rtl' | 'ltr';
  labels: HeaderLabels;
}

/**
 * End-aligned trailing "More" menu (`ms-auto shrink-0`).
 *
 * Built on Radix DropdownMenu for full WAI-ARIA Menu Button accessibility:
 * - `aria-haspopup="menu"` and `aria-expanded` on the trigger
 * - Enter / Space / ArrowDown to open, Arrow keys to traverse, Esc to close with focus return
 * - Mutually exclusive auth items (loading / login / logout) with zero layout jump
 * - Tri-state theme selector (light / dark / system) reflecting the active preference
 * - Keyboard shortcuts trigger contract
 * - Collapsed primary navigation section below 768px (`md:hidden`)
 */
export const HeaderMoreMenu: React.FC<HeaderMoreMenuProps> = ({
  navItems,
  showNavItemsOnDesktop = false,
  auth,
  onLogin,
  onLogout,
  themeMode,
  onThemeModeChange,
  onOpenShortcuts,
  extraMenuItems,
  dir,
  labels,
}) => {
  const [open, setOpen] = useState<boolean>(false);

  // Reset controlled menu state cleanly if unmounted while open
  useEffect(() => {
    return () => {
      setOpen(false);
    };
  }, []);

  const authModel = resolveAuthMenuModel(auth);

  const handleThemeChange = (value: string) => {
    if (value === 'light' || value === 'dark' || value === 'system') {
      onThemeModeChange(value);
    }
  };

  return (
    <div className="ms-auto flex items-center shrink-0">
      <DropdownMenu open={open} onOpenChange={setOpen} dir={dir} modal={false}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={labels.moreMenuTriggerLabel}
            aria-haspopup="menu"
            aria-expanded={open}
            data-testid="header-more-trigger"
            className="inline-flex h-10 w-10 sm:h-9 sm:w-9 items-center justify-center rounded-lg border border-border bg-card text-foreground transition-[color,background-color,border-color,transform] duration-150 hover:bg-surface hover:border-primary/40 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background data-[state=open]:bg-surface data-[state=open]:border-primary/50 cursor-pointer motion-reduce:transition-none motion-reduce:active:scale-100"
          >
            <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>

        <DropdownMenuContent
          align="end"
          sideOffset={8}
          className="w-60 max-w-[calc(100vw-2rem)]"
          data-testid="header-more-menu"
        >
          {/* Narrow-viewport collapsed primary navigation (< 768px / md), or always when tier-2 rail is hidden */}
          {navItems.length > 0 && (
            <div className={showNavItemsOnDesktop ? undefined : 'md:hidden'}>
              <DropdownMenuLabel>{labels.navigationGroupLabel}</DropdownMenuLabel>
              <DropdownMenuGroup>
                {navItems.map((item) => (
                  <DropdownMenuItem
                    key={item.id}
                    disabled={item.disabled}
                    onSelect={() => {
                      item.onSelect?.();
                    }}
                    className={item.isActive ? 'text-primary font-semibold bg-surface/70' : undefined}
                  >
                    <span className="truncate">{item.label}</span>
                    {item.isActive && (
                      <Check
                        className="ms-auto h-3.5 w-3.5 shrink-0 text-primary"
                        aria-hidden="true"
                      />
                    )}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
            </div>
          )}

          {/* Account / Auth (mutually exclusive: loading | unauthenticated | authenticated) */}
          <DropdownMenuLabel>{labels.accountGroupLabel}</DropdownMenuLabel>
          <DropdownMenuGroup>
            {authModel.kind === 'loading' && (
              <DropdownMenuItem disabled data-testid="header-auth-loading">
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground" aria-hidden="true" />
                <span className="truncate text-muted-foreground">{labels.authLoadingLabel}</span>
              </DropdownMenuItem>
            )}

            {authModel.kind === 'login' && (
              <DropdownMenuItem
                data-testid="header-auth-login"
                onSelect={() => {
                  onLogin?.();
                }}
              >
                <LogIn className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="truncate">{labels.loginLabel}</span>
              </DropdownMenuItem>
            )}

            {authModel.kind === 'logout' && (
              <>
                <div
                  className="flex items-center gap-2.5 px-2.5 py-1.5 text-xs text-foreground select-none"
                  data-testid="header-auth-identity"
                >
                  <UserRound className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                  <div className="min-w-0 flex-1 text-start">
                    <div className="truncate font-semibold leading-snug text-foreground">
                      {authModel.displayName}
                    </div>
                    {authModel.subtitle && (
                      <div className="truncate text-[11px] leading-snug text-muted-foreground">
                        {authModel.subtitle}
                      </div>
                    )}
                  </div>
                </div>
                <DropdownMenuItem
                  destructive
                  data-testid="header-auth-logout"
                  onSelect={() => {
                    onLogout?.();
                  }}
                >
                  <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{labels.logoutLabel}</span>
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuGroup>

          <DropdownMenuSeparator />

          {/* Tri-state Theme Mode selector (Light / Dark / System) */}
          <DropdownMenuLabel>{labels.themeGroupLabel}</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={themeMode} onValueChange={handleThemeChange}>
            <DropdownMenuRadioItem value="light" data-testid="header-theme-light">
              <Sun className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span>{labels.themeLightLabel}</span>
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="dark" data-testid="header-theme-dark">
              <Moon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span>{labels.themeDarkLabel}</span>
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="system" data-testid="header-theme-system">
              <Monitor className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span>{labels.themeSystemLabel}</span>
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>

          <DropdownMenuSeparator />

          {/* Keyboard Shortcuts trigger contract */}
          <DropdownMenuItem
            data-testid="header-shortcuts-trigger"
            disabled={!onOpenShortcuts}
            onSelect={() => {
              onOpenShortcuts?.();
            }}
          >
            <Keyboard className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="truncate">{labels.shortcutsLabel}</span>
            {labels.shortcutsHint && (
              <DropdownMenuShortcut dir="ltr">{labels.shortcutsHint}</DropdownMenuShortcut>
            )}
          </DropdownMenuItem>

          {/* Optional consumer-supplied menu actions */}
          {extraMenuItems && extraMenuItems.length > 0 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                {extraMenuItems.map((item) => (
                  <DropdownMenuItem
                    key={item.id}
                    destructive={item.destructive}
                    disabled={item.disabled}
                    onSelect={item.onSelect}
                  >
                    {item.icon}
                    <span className="truncate">{item.label}</span>
                    {item.shortcut && (
                      <DropdownMenuShortcut dir="ltr">{item.shortcut}</DropdownMenuShortcut>
                    )}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
};
