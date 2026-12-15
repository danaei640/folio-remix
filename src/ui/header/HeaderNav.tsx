import React from 'react';
import type { HeaderNavItem } from './types';

export interface HeaderNavProps {
  items: readonly HeaderNavItem[];
  ariaLabel: string;
}

/**
 * Start-anchored horizontal primary navigation list placed immediately after
 * the brand block, separated by `--header-brand-nav-gap`.
 *
 * Collapses below `md` (768px) so items fold into the trailing "More" menu
 * without wrapping or pushing trailing controls off-screen.
 */
export const HeaderNav: React.FC<HeaderNavProps> = ({ items, ariaLabel }) => {
  if (items.length === 0) {
    return null;
  }

  return (
    <nav
      aria-label={ariaLabel}
      className="hidden md:block ms-[var(--header-brand-nav-gap)] min-w-0 flex-1 overflow-x-clip"
    >
      <ul className="flex items-center gap-[var(--header-nav-item-gap)] list-none m-0 p-0">
        {items.map((item) => {
          const baseClasses =
            'relative inline-flex items-center h-[var(--header-height)] whitespace-nowrap shrink-0 text-sm font-sans-ui transition-colors duration-150 border-b-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background rounded-xs';
          const stateClasses = item.isActive
            ? 'border-primary text-foreground font-semibold'
            : 'border-transparent text-muted-foreground font-medium hover:text-foreground';
          const disabledClasses = item.disabled
            ? 'pointer-events-none opacity-50'
            : 'cursor-pointer';

          const isLink = Boolean(item.href && item.href !== '#');

          return (
            <li key={item.id} className="shrink-0">
              {isLink ? (
                <a
                  href={item.href}
                  aria-current={item.isActive ? 'page' : undefined}
                  aria-disabled={item.disabled || undefined}
                  tabIndex={item.disabled ? -1 : undefined}
                  onClick={(event) => {
                    if (item.disabled) {
                      event.preventDefault();
                      return;
                    }
                    if (item.onSelect) {
                      event.preventDefault();
                      item.onSelect();
                    }
                  }}
                  className={`${baseClasses} ${stateClasses} ${disabledClasses}`}
                >
                  {item.label}
                </a>
              ) : (
                <button
                  type="button"
                  disabled={item.disabled}
                  aria-current={item.isActive ? 'page' : undefined}
                  onClick={() => {
                    if (!item.disabled) {
                      item.onSelect?.();
                    }
                  }}
                  className={`${baseClasses} ${stateClasses} ${disabledClasses} bg-transparent`}
                >
                  {item.label}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
};
