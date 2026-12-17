import React from 'react';
import { toPersianDigits } from '../../lib/i18n';
import type { HeaderNavItem } from './types';

export interface HeaderNavProps {
  items: readonly HeaderNavItem[];
  ariaLabel: string;
}

/**
 * Tier-2 navigation rail item list (Stitch "Folio — Index" two-tier header).
 *
 * Each item renders as a compact pill link: optional leading icon, label, and
 * optional trailing tabular counter. The active item fills with
 * `surface-container-high`; idle items reveal `surface-container` on hover.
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
      className="hidden md:block min-w-0 flex-1 overflow-x-clip"
    >
      <ul className="flex items-center gap-1 list-none m-0 p-0">
        {items.map((item) => {
          const baseClasses =
            'group inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md whitespace-nowrap shrink-0 text-xs font-sans-ui font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background cursor-pointer';
          const stateClasses = item.isActive
            ? 'bg-[var(--surface-container-high)] text-foreground font-semibold'
            : 'bg-transparent text-[var(--on-surface-variant)] hover:bg-[var(--surface-container)] hover:text-foreground';
          const disabledClasses = item.disabled
            ? 'pointer-events-none opacity-50'
            : '';

          const isLink = Boolean(item.href && item.href !== '#');
          const Icon = item.icon;

          const content = (
            <>
              {Icon && (
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    item.isActive ? 'text-[var(--primary)]' : 'text-[var(--on-surface-variant)] group-hover:text-foreground'
                  }`}
                  aria-hidden="true"
                />
              )}
              <span>{item.label}</span>
              {typeof item.count === 'number' && (
                <span
                  className={`px-1.5 py-px rounded-full text-[10px] tabular-nums leading-4 ${
                    item.isActive
                      ? 'bg-[var(--surface-container-highest)] text-[var(--on-surface-variant)]'
                      : 'bg-[var(--surface-container)] text-[var(--on-surface-variant)] group-hover:bg-[var(--surface-container-highest)]'
                  }`}
                >
                  {toPersianDigits(item.count)}
                </span>
              )}
            </>
          );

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
                  {content}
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
                  className={`${baseClasses} ${stateClasses} ${disabledClasses} border-0`}
                >
                  {content}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
};