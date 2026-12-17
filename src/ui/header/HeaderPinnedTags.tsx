import React from 'react';
import { toPersianDigits } from '../../lib/i18n';
import type { HeaderPinnedTag } from './types';

export interface HeaderPinnedTagsProps {
  tags: readonly HeaderPinnedTag[];
  ariaLabel: string;
  onOpenTag: (tagName: string) => void;
}

/**
 * Trailing pinned-tags strip of the tier-2 navigation rail (Stitch "Folio —
 * Index" two-tier header). Renders pill-shaped action chips with a leading
 * hash mark; selecting a chip navigates to the tag's article page.
 *
 * Hidden below `md` (768px) alongside the primary navigation to keep the rail
 * uncluttered on narrow viewports.
 */
export const HeaderPinnedTags: React.FC<HeaderPinnedTagsProps> = ({
  tags,
  ariaLabel,
  onOpenTag,
}) => {
  if (tags.length === 0) {
    return null;
  }

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="hidden md:flex items-center gap-1.5 shrink-0"
    >
      {tags.map((tag) => (
        <button
          key={tag.name}
          type="button"
          onClick={() => onOpenTag(tag.name)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--surface-container)] text-[var(--on-surface-variant)] border border-[var(--outline-variant)] font-sans-ui text-[11px] transition-colors duration-150 hover:border-[var(--primary)] hover:text-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background cursor-pointer"
        >
          <span aria-hidden="true" className="text-[var(--primary)] font-bold">#</span>
          <bdi>{tag.name}</bdi>
          {typeof tag.count === 'number' && (
            <span className="tabular-nums text-[var(--text-muted)]">
              {toPersianDigits(tag.count)}
            </span>
          )}
        </button>
      ))}
    </div>
  );
};