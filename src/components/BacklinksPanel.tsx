import React, { useMemo } from 'react';
import { ArrowUpLeft, Link2, AlertCircle } from 'lucide-react';
import type { PlateBlock, PostRecord } from '../types/folio';
import { computeDocumentBacklinks } from '../lib/backlinksEngine';
import { formatDateShort } from '../lib/utils';
import { t, toPersianDigits } from '../lib/i18n';
import { Separator } from './ui/separator';

export interface BacklinksPanelProps {
  currentPost: Pick<PostRecord, 'id' | 'slug' | 'title' | 'contentBlocks' | 'rawMarkdown' | 'fields'>;
  allPosts: PostRecord[];
  onNavigatePost: (postId: string) => void;
  /** Pass live unsaved document state when mounted inside the editor */
  liveOverrides?: {
    title?: string;
    blocks?: PlateBlock[];
    resources?: string;
  };
  /** Reader view hides the entire section when there are neither incoming nor outgoing links */
  showEmptyState?: boolean;
}

function renderFormattedSnippet(snippet: string): React.ReactNode {
  const parts: React.ReactNode[] = [];
  const regex = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = regex.exec(snippet)) !== null) {
    if (match.index > lastIndex) {
      parts.push(snippet.slice(lastIndex, match.index));
    }
    const target = (match[1] || '').split('#')[0].trim();
    const label = (match[2] || target).trim();
    parts.push(
      <span
        key={`wl-${keyIdx++}`}
        className="text-[var(--primary)] dark:text-[var(--primary)] font-medium"
      >
        {label}
      </span>
    );
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < snippet.length) {
    parts.push(snippet.slice(lastIndex));
  }

  return parts.length > 0 ? parts : snippet;
}

export const BacklinksPanel: React.FC<BacklinksPanelProps> = ({
  currentPost,
  allPosts,
  onNavigatePost,
  liveOverrides,
  showEmptyState = false,
}) => {
  const { incoming, outgoing, unresolvedOutgoingCount } = useMemo(
    () => computeDocumentBacklinks(currentPost, allPosts, liveOverrides),
    [currentPost, allPosts, liveOverrides]
  );

  if (!showEmptyState && incoming.length === 0 && outgoing.length === 0) {
    return null;
  }

  return (
    <section
      dir="rtl"
      data-testid="backlinks-panel"
      aria-label={t('backlinks.title')}
      className="mt-12 font-sans-ui space-y-6"
    >
      <Separator />
      <div className="pt-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-serif-display font-bold text-foreground">
          {t('backlinks.title')}
        </h2>
        <div className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
          <span>
            {t('backlinks.incoming_title')}: {toPersianDigits(incoming.length)}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {t('backlinks.outgoing_title')}: {toPersianDigits(outgoing.length)}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Incoming Backlinks Column */}
        <div className="space-y-3">
          <h3 className="text-xs font-semibold text-text-secondary">
            {t('backlinks.incoming_title')}
          </h3>

          {incoming.length === 0 ? (
            <p className="text-xs text-muted-foreground py-3 border-t border-border/70 leading-relaxed">
              {t('backlinks.incoming_empty')}
            </p>
          ) : (
            <ul className="divide-y divide-border/80 border-t border-border/80">
              {incoming.map((item) => (
                <li key={item.sourcePost.id} className="py-3 first:pt-3">
                  <button
                    type="button"
                    onClick={() => onNavigatePost(item.sourcePost.id)}
                    className="w-full text-right group space-y-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-serif-display font-bold text-foreground group-hover:text-[var(--primary)] dark:group-hover:text-[var(--primary)] transition-colors leading-snug">
                        {item.sourcePost.title}
                      </span>
                      <ArrowUpLeft className="w-3.5 h-3.5 text-muted-foreground group-hover:text-[var(--primary)] dark:group-hover:text-[var(--primary)] shrink-0 mt-0.5 transition-colors" />
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground tabular-nums">
                      <span>
                        {String(
                          item.sourcePost.fields?.type ||
                            item.sourcePost.tags[0] ||
                            t('post.default_type')
                        )}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {formatDateShort(
                          String(
                            item.sourcePost.fields?.issueDate ||
                              item.sourcePost.publishedAt ||
                              item.sourcePost.updatedAt
                          )
                        )}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {t('backlinks.mentions_count', {
                          count: toPersianDigits(item.matchCount),
                        })}
                      </span>
                    </div>
                    {item.snippet && (
                      <p className="text-xs text-text-secondary line-clamp-2 leading-relaxed pt-0.5">
                        {renderFormattedSnippet(item.snippet)}
                      </p>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Outgoing WikiLinks Column */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-text-secondary">
              {t('backlinks.outgoing_title')}
            </h3>
            {unresolvedOutgoingCount > 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-400 tabular-nums">
                <AlertCircle className="w-3 h-3" />
                <span>
                  {toPersianDigits(unresolvedOutgoingCount)} {t('backlinks.unresolved_tag')}
                </span>
              </span>
            )}
          </div>

          {outgoing.length === 0 ? (
            <p className="text-xs text-muted-foreground py-3 border-t border-border/70 leading-relaxed">
              {t('backlinks.outgoing_empty')}
            </p>
          ) : (
            <ul className="divide-y divide-border/80 border-t border-border/80">
              {outgoing.map((link) => (
                <li key={link.rawTarget} className="py-2.5">
                  {link.resolvedPost ? (
                    <button
                      type="button"
                      onClick={() => onNavigatePost(link.resolvedPost!.id)}
                      className="w-full text-right group flex items-center justify-between gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-foreground group-hover:text-[var(--primary)] dark:group-hover:text-[var(--primary)] transition-colors truncate">
                          {link.resolvedPost.title}
                        </div>
                        {link.displayLabel !== link.resolvedPost.title && (
                          <div className="text-[11px] text-muted-foreground truncate">
                            [[{link.displayLabel}]]
                          </div>
                        )}
                      </div>
                      <Link2 className="w-3.5 h-3.5 text-[var(--primary)] dark:text-[var(--primary)] shrink-0" />
                    </button>
                  ) : (
                    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="truncate font-mono" dir="auto">
                        [[{link.rawTarget}]]
                      </span>
                      <span className="text-[11px] text-amber-700 dark:text-amber-400 shrink-0">
                        {t('backlinks.unresolved_tag')}
                      </span>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
};
