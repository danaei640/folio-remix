import React from 'react';
import { Search } from 'lucide-react';

export interface HeaderSearchTriggerProps {
  /** Accessible label & visible placeholder text. */
  label: string;
  /** Optional keycap hint (e.g. '⌘K') rendered in a bordered chip. */
  hint?: string;
  /** Triggered when the search surface is requested. */
  onOpenSearch: () => void;
}

/**
 * Tier-1 search trigger button (Stitch "Folio — Index" two-tier header).
 *
 * A quiet container-low bordered button with a leading search glyph, label,
 * and trailing keycap hint. Opens the workspace command palette / search
 * dialog rather than being an input itself.
 */
export const HeaderSearchTrigger: React.FC<HeaderSearchTriggerProps> = ({
  label,
  hint,
  onOpenSearch,
}) => {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-label={label}
      title={label}
      onClick={onOpenSearch}
      data-testid="header-search-trigger"
      className="h-9 inline-flex items-center gap-2 px-3 rounded-md bg-[var(--surface-container-low)] text-[var(--on-surface-variant)] border border-[var(--outline-variant)] font-sans-ui text-xs transition-colors duration-150 hover:border-[var(--primary)] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background cursor-pointer"
    >
      <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="hidden sm:inline max-w-40 truncate">{label}</span>
      {hint && (
        <span
          dir="ltr"
          aria-hidden="true"
          className="px-1.5 py-0.5 rounded bg-[var(--surface-container)] border border-[var(--outline-variant)] text-[10px] leading-none text-[var(--text-muted)]"
        >
          {hint}
        </span>
      )}
    </button>
  );
};