import React, { useState, useRef } from 'react';
import {
  Info,
  AlertTriangle,
  Lightbulb,
  BookOpen,
  Quote,
  ArrowUpRight,
  CheckSquare,
  Square,
  CheckCircle2,
  Bug,
  Sparkles,
  Highlighter,
  MessageSquareText,
  Trash2,
  Edit3,
} from 'lucide-react';
import type {
  MediaAssetRecord,
  PlateBlock,
  PostRecord,
  ReaderNoteRecord,
  TextDirection,
} from '../types/folio';
import { MediaGroupGrid, ImageWithFallback } from './MediaGroupAndLightbox';
import { formatDateShort } from '../lib/utils';
import { t, toPersianDigits } from '../lib/i18n';

interface BlockRendererProps {
  blocks: PlateBlock[];
  allPosts: PostRecord[];
  onNavigatePost: (postIdOrSlug: string) => void;
  documentDirection?: TextDirection;
  justifyParagraphs?: boolean;
  enableDropCap?: boolean;
  vaultAssets?: MediaAssetRecord[];
  readerNotes?: ReaderNoteRecord[];
  highlightedBlockId?: string | null;
  onUpdateReaderNote?: (noteId: string, noteText: string) => void;
  onDeleteReaderNote?: (noteId: string) => void;
}

export function stripOutlineMarkdown(raw: string): string {
  if (!raw) return '';
  return toPersianDigits(
    raw
      .replace(/%%[\s\S]*?%%/g, '')
      .replace(/!\[\[[^\]]+\]\]/g, '')
      .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
      .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
      .replace(/\[\[([^\]]+)\]\]/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/(\*\*\*|\*\*|__|~~|==|\*|_|\`)/g, '')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

const MermaidDiagramBlock: React.FC<{ code: string }> = ({ code }) => {
  const lines = code
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('graph ') && !l.startsWith('flowchart '));

  interface ParsedEdge {
    fromId: string;
    fromLabel: string;
    edgeLabel: string;
    toId: string;
    toLabel: string;
  }

  const edges: ParsedEdge[] = [];
  const nodeLabels: Record<string, string> = {};

  const parseNodeToken = (token: string) => {
    const m = token.trim().match(/^([A-Za-z0-9_]+)(?:[\[\(\{]([^\]\)\}]+)[\]\)\}])?$/);
    if (m) {
      const id = m[1];
      const label = m[2] || nodeLabels[id] || id;
      nodeLabels[id] = label;
      return { id, label };
    }
    return { id: token.trim(), label: token.trim() };
  };

  for (const line of lines) {
    const arrowMatch = line.match(/^(.+?)\s*-->\s*(?:\|([^|]+)\|\s*)?(.+)$/);
    if (arrowMatch) {
      const from = parseNodeToken(arrowMatch[1]);
      const edgeLabel = arrowMatch[2]?.trim() || '';
      const to = parseNodeToken(arrowMatch[3]);
      edges.push({
        fromId: from.id,
        fromLabel: nodeLabels[from.id] || from.label,
        edgeLabel,
        toId: to.id,
        toLabel: nodeLabels[to.id] || to.label,
      });
    }
  }

  const uniqueNodes = Array.from(
    new Set(edges.flatMap((e) => [e.fromId, e.toId]))
  );

  return (
    <div className="my-6 p-5 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F1F5F9]/70 dark:bg-[#111A2E]">
      <div className="flex items-center justify-between mb-3 text-xs text-[#64748B] dark:text-[#94A3B8] font-sans-ui">
        <span>{t('block.diagram.title')}</span>
      </div>
      {uniqueNodes.length > 0 ? (
        <div className="flex flex-wrap items-center justify-center gap-3 py-3">
          {edges.map((edge, idx) => (
            <React.Fragment key={idx}>
              {idx === 0 && (
                <div className="px-3.5 py-2 rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-[#F8FAFC] dark:bg-[#0B111E] text-xs font-sans-ui font-medium shadow-2xs">
                  {toPersianDigits(nodeLabels[edge.fromId] || edge.fromLabel)}
                </div>
              )}
              <div className="flex flex-col items-center text-[11px] text-[#64748B]  px-1">
                {edge.edgeLabel && (
                  <span className="text-[10px] text-[#1E40AF] dark:text-[#38BDF8] mb-0.5">
                    {toPersianDigits(edge.edgeLabel)}
                  </span>
                )}
                <span>───▶</span>
              </div>
              <div className="px-3.5 py-2 rounded-md border border-[#1E40AF]/35 dark:border-[#38BDF8]/35 bg-[#F8FAFC] dark:bg-[#0B111E] text-xs font-sans-ui font-medium shadow-2xs">
                {toPersianDigits(nodeLabels[edge.toId] || edge.toLabel)}
              </div>
            </React.Fragment>
          ))}
        </div>
      ) : (
        <pre className="text-xs  overflow-x-auto p-2">{code}</pre>
      )}
    </div>
  );
};

export function formatLatexTokens(latex: string): string {
  return latex
    .replace(/\\cdot/g, '·')
    .replace(/\\times/g, '×')
    .replace(/\\approx/g, '≈')
    .replace(/\\neq/g, '≠')
    .replace(/\\leq/g, '≤')
    .replace(/\\geq/g, '≥')
    .replace(/\\pm/g, '±')
    .replace(/\\infty/g, '∞')
    .replace(/\\sum_\{([^}]+)\}\^\{([^}]+)\}/g, '∑($1 → $2)')
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '($1) / ($2)')
    .replace(/\\sqrt\{([^}]+)\}/g, '√($1)')
    .replace(/\\alpha_i/g, 'αᵢ')
    .replace(/\\alpha/g, 'α')
    .replace(/\\beta/g, 'β')
    .replace(/\\gamma/g, 'γ')
    .replace(/\\delta/g, 'δ')
    .replace(/\\lambda/g, 'λ')
    .replace(/\\pi/g, 'π')
    .replace(/\\sigma/g, 'σ')
    .replace(/\\omega/g, 'ω')
    .replace(/S_i/g, 'Sᵢ')
    .replace(/RT_\{60\}/g, 'RT₆₀')
    .replace(/\\text\{([^}]+)\}/g, '$1');
}

const MathEquationBlock: React.FC<{ latex: string }> = ({ latex }) => {
  const formatted = formatLatexTokens(latex);

  return (
    <div
      dir="ltr"
      className="my-6 py-4 px-6 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F1F5F9]/60 dark:bg-[#111A2E]/60 text-center"
    >
      <div className="text-base sm:text-lg font-serif-display italic tracking-wide text-[#0F172A] dark:text-[#F1F5F9]">
        {formatted}
      </div>
    </div>
  );
};

function resolveMediaUrl(
  rawTarget: string,
  allPosts: PostRecord[],
  vaultAssets?: MediaAssetRecord[]
): { url: string; mimeType?: string } | null {
  const cleaned = rawTarget.trim().replace(/\\/g, '/').replace(/^\.\//, '');
  if (
    cleaned.startsWith('/') ||
    cleaned.startsWith('http://') ||
    cleaned.startsWith('https://') ||
    cleaned.startsWith('data:')
  ) {
    return { url: cleaned };
  }

  const lower = cleaned.toLowerCase();
  const base = lower.split('/').pop() || lower;

  if (vaultAssets && vaultAssets.length > 0) {
    const foundAsset = vaultAssets.find(
      (a) =>
        a.originalName.toLowerCase() === lower ||
        a.originalName.toLowerCase() === base ||
        a.publicUrl.toLowerCase().endsWith(base)
    );
    if (foundAsset) {
      return { url: foundAsset.publicUrl, mimeType: foundAsset.mimeType };
    }
  }

  for (const p of allPosts) {
    for (const b of p.contentBlocks || []) {
      if (b.type === 'media' && b.mediaUrl) {
        if (
          b.mediaAlt?.toLowerCase() === base ||
          b.mediaUrl.toLowerCase().endsWith(base)
        ) {
          return { url: b.mediaUrl };
        }
      }
      if (b.type === 'media-group' && b.mediaItems) {
        for (const item of b.mediaItems) {
          if (
            item.originalName?.toLowerCase() === base ||
            item.alt?.toLowerCase() === base ||
            item.url.toLowerCase().endsWith(base)
          ) {
            return { url: item.url, mimeType: item.mimeType };
          }
        }
      }
    }
  }

  if (
    /\.(png|jpe?g|webp|gif|svg|avif|bmp|ico|mp4|webm|mov|m4v|ogv|mkv|avi|mp3|wav|ogg|m4a|flac)$/i.test(
      base
    )
  ) {
    return { url: cleaned };
  }

  return null;
}

const WikiLinkToken: React.FC<{
  targetTitle: string;
  displayLabel: string;
  allPosts: PostRecord[];
  onNavigatePost: (postIdOrSlug: string) => void;
}> = ({ targetTitle, displayLabel, allPosts, onNavigatePost }) => {
  const [hovered, setHovered] = useState(false);

  const baseTitle = targetTitle.split('#')[0].split('^')[0].trim();

  const matchedPost = allPosts.find(
    (p) =>
      p.title.toLowerCase() === baseTitle.toLowerCase() ||
      p.slug.toLowerCase() === baseTitle.toLowerCase() ||
      (baseTitle.length > 2 && p.title.toLowerCase().includes(baseTitle.toLowerCase()))
  );

  return (
    <span
      className="relative inline-block"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <button
        type="button"
        onClick={() => {
          if (matchedPost) {
            onNavigatePost(matchedPost.id);
          }
        }}
        className={`inline-flex items-center gap-0.5 border-b border-dashed transition-colors font-medium ${
          matchedPost
            ? 'text-[#1E40AF] dark:text-[#38BDF8] border-[#1E40AF]/60 dark:border-[#38BDF8]/60 hover:border-[#1E40AF]'
            : 'text-[#64748B] border-[#64748B]/50 cursor-default'
        }`}
      >
        <bdi>{toPersianDigits(displayLabel)}</bdi>
        {matchedPost && <ArrowUpRight className="w-3 h-3 inline shrink-0" />}
      </button>

      {hovered && matchedPost && (
        <span
          role="tooltip"
          dir="rtl"
          className="absolute right-0 bottom-full mb-2 z-20 w-72 sm:w-80 p-3.5 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#111A2E] shadow-xl text-right font-sans-ui block pointer-events-auto"
        >
          {matchedPost.coverImage && (
            <span className="block w-full h-28 rounded overflow-hidden mb-2.5 bg-[#E2E8F0] dark:bg-[#1E293B]">
              <ImageWithFallback
                src={matchedPost.coverImage}
                alt={matchedPost.title}
                className="w-full h-full object-cover"
              />
            </span>
          )}
          <span className="block text-[11px] text-[#64748B] dark:text-[#94A3B8] mb-1">
            <span className="text-[#1E40AF] dark:text-[#38BDF8] font-medium">
              {toPersianDigits(
                String(
                  matchedPost.fields.type ||
                    matchedPost.tags[0] ||
                    t('app.new_post.default_type')
                )
              )}
            </span>
            <span aria-hidden="true"> • </span>
            <span>{formatDateShort(matchedPost.publishedAt || matchedPost.updatedAt)}</span>
          </span>
          <span className="block text-sm font-serif-display font-semibold text-[#0F172A] dark:text-[#F1F5F9] leading-snug mb-1">
            {toPersianDigits(matchedPost.title)}
          </span>
          <span className="block text-xs text-[#475569] dark:text-[#94A3B8] line-clamp-2 leading-relaxed">
            {toPersianDigits(
              String(
                matchedPost.fields.abstract ||
                  matchedPost.fields.description ||
                  t('block.wiki.read_article')
              )
            )}
          </span>
        </span>
      )}
    </span>
  );
};

interface ReaderHighlightMarkProps {
  note: ReaderNoteRecord;
  matchedText: string;
  onUpdateReaderNote?: (noteId: string, noteText: string) => void;
  onDeleteReaderNote?: (noteId: string) => void;
}

const ReaderHighlightMark: React.FC<ReaderHighlightMarkProps> = ({
  note,
  matchedText,
  onUpdateReaderNote,
  onDeleteReaderNote,
}) => {
  const [hovered, setHovered] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draftNote, setDraftNote] = useState(note.noteText || '');
  const closeTimerRef = useRef<number | null>(null);

  const openMenu = () => {
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setHovered(true);
  };

  const scheduleCloseMenu = () => {
    if (editing) return;
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = window.setTimeout(() => {
      setHovered(false);
    }, 220);
  };

  const hasHandwrittenNote = Boolean(note.noteText && note.noteText.trim().length > 0);

  return (
    <span
      className="relative inline"
      onMouseEnter={openMenu}
      onMouseLeave={scheduleCloseMenu}
    >
      <mark
        onClick={(e) => {
          e.stopPropagation();
          openMenu();
        }}
        className={`px-1 py-0.5 rounded-xs cursor-pointer transition-colors ${
          hasHandwrittenNote
            ? 'bg-[#EAB308]/28 dark:bg-[#EAB308]/32 text-inherit border-b-2 border-[#CA8A04] dark:border-[#EAB308] hover:bg-[#EAB308]/40'
            : 'bg-[#EAB308]/20 dark:bg-[#EAB308]/25 text-inherit border-b border-[#CA8A04] hover:bg-[#EAB308]/32'
        }`}
      >
        {toPersianDigits(matchedText)}
        {hasHandwrittenNote && (
          <sup className="inline-flex items-center mr-1 text-[10px] font-sans-ui font-bold text-[#A16207] dark:text-[#FACC15]">
            <MessageSquareText className="w-3 h-3 inline" />
          </sup>
        )}
      </mark>

      {hovered && (
        <span
          dir="rtl"
          onMouseEnter={openMenu}
          onMouseLeave={scheduleCloseMenu}
          onClick={(e) => e.stopPropagation()}
          className="absolute z-20 bottom-full right-0 mb-2 w-72 sm:w-80 p-3.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#111A2E] shadow-2xl font-sans-ui text-right block"
        >
          <span className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-[#E2E8F0] dark:border-[#1E293B]">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#1E40AF] dark:text-[#38BDF8]">
              {hasHandwrittenNote ? (
                <>
                  <MessageSquareText className="w-3.5 h-3.5 text-[#CA8A04]" />
                  <span>{t('reader.note.hover_label')}</span>
                </>
              ) : (
                <>
                  <Highlighter className="w-3.5 h-3.5 text-[#CA8A04]" />
                  <span>{t('reader.note.highlighted_only')}</span>
                </>
              )}
            </span>

            <span className="inline-flex items-center gap-1">
              {onUpdateReaderNote && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftNote(note.noteText || '');
                    setEditing((prev) => !prev);
                  }}
                  className="p-1 rounded hover:bg-[#E2E8F0] dark:hover:bg-[#1E293B] text-[#64748B] hover:text-[#0F172A] dark:hover:text-white transition-colors"
                  title={t('reader.note.edit')}
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
              )}
              {onDeleteReaderNote && (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteReaderNote(note.id);
                    setHovered(false);
                  }}
                  className="p-1 rounded hover:bg-red-500/10 text-[#64748B] hover:text-red-600 transition-colors"
                  title={t('reader.note.delete')}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </span>
          </span>

          {editing ? (
            <span className="block space-y-2">
              <textarea
                rows={3}
                value={draftNote}
                onChange={(e) => setDraftNote(e.target.value)}
                placeholder={t('reader.selection.note_placeholder')}
                className="w-full p-2 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F1F5F9] dark:bg-[#0B111E] text-xs text-[#0F172A] dark:text-[#F1F5F9] leading-relaxed focus:outline-none focus:border-[#1E40AF]"
              />
              <span className="flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="px-2.5 py-1 rounded text-[11px] text-[#64748B] hover:text-[#0F172A]"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (onUpdateReaderNote) {
                      onUpdateReaderNote(note.id, draftNote);
                    }
                    setEditing(false);
                  }}
                  className="px-3 py-1 rounded bg-[#1E40AF] hover:bg-[#1E3A8A] text-white text-[11px] font-semibold"
                >
                  {t('reader.selection.save_note')}
                </button>
              </span>
            </span>
          ) : hasHandwrittenNote ? (
            <span className="block p-2.5 rounded-lg bg-[#F1F5F9] dark:bg-[#0B111E] border border-[#E2E8F0] dark:border-[#1E293B] text-xs text-[#0F172A] dark:text-[#F1F5F9] leading-relaxed whitespace-pre-wrap">
              {toPersianDigits(note.noteText)}
            </span>
          ) : (
            <span className="flex items-center justify-between gap-2 text-[11px] text-[#64748B]">
              <span>{t('reader.note.highlighted_only')}</span>
              {onUpdateReaderNote && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftNote('');
                    setEditing(true);
                  }}
                  className="text-[#1E40AF] dark:text-[#38BDF8] font-semibold hover:underline"
                >
                  + {t('reader.selection.add_note')}
                </button>
              )}
            </span>
          )}
        </span>
      )}
    </span>
  );
};

function renderTextWithReaderHighlights(
  segment: string,
  readerNotes?: ReaderNoteRecord[],
  onUpdateReaderNote?: (noteId: string, noteText: string) => void,
  onDeleteReaderNote?: (noteId: string) => void
): React.ReactNode {
  if (!segment || !readerNotes || readerNotes.length === 0) {
    return toPersianDigits(segment);
  }

  const validNotes = readerNotes
    .filter((n) => n.selectedText && n.selectedText.trim().length >= 2)
    .sort((a, b) => b.selectedText.length - a.selectedText.length);

  if (validNotes.length === 0) return toPersianDigits(segment);

  let nodes: React.ReactNode[] = [segment];

  for (const note of validNotes) {
    const needle = note.selectedText.trim();
    if (!needle) continue;

    const nextNodes: React.ReactNode[] = [];
    for (const item of nodes) {
      if (typeof item !== 'string') {
        nextNodes.push(item);
        continue;
      }
      const idx = item.indexOf(needle);
      if (idx === -1) {
        nextNodes.push(item);
        continue;
      }
      const before = item.slice(0, idx);
      const match = item.slice(idx, idx + needle.length);
      const after = item.slice(idx + needle.length);
      if (before) nextNodes.push(before);
      nextNodes.push(
        <ReaderHighlightMark
          key={`${note.id}-${idx}`}
          note={note}
          matchedText={match}
          onUpdateReaderNote={onUpdateReaderNote}
          onDeleteReaderNote={onDeleteReaderNote}
        />
      );
      if (after) nextNodes.push(after);
    }
    nodes = nextNodes;
  }

  return (
    <>
      {nodes.map((n, i) => (
        <React.Fragment key={i}>
          {typeof n === 'string' ? toPersianDigits(n) : n}
        </React.Fragment>
      ))}
    </>
  );
}

export function renderInlineObsidianContent(
  text: string,
  allPosts: PostRecord[],
  onNavigatePost: (postIdOrSlug: string) => void,
  vaultAssets?: MediaAssetRecord[],
  readerNotes?: ReaderNoteRecord[],
  onUpdateReaderNote?: (noteId: string, noteText: string) => void,
  onDeleteReaderNote?: (noteId: string) => void
): React.ReactNode[] {
  if (!text) return [];

  const withoutComments = text.replace(/%%[\s\S]*?%%/g, '');

  const tokenRegex =
    /(!\[\[[^\]]+\]\]|!\[[^\]]*\]\([^)]+\)|\[\[[^\]]+\]\]|\[[^\]]+\]\([^)]+\)|`[^`]+`|\$[^$\n]+\$|\*\*\*[^*]+\*\*\*|\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|==[^=]+==|\*[^*\n]+\*|(?<![A-Za-z0-9])_[^_\s][^_\n]*_(?![A-Za-z0-9])|\[\^[^\]]+\]|\[[A-Za-z0-9_-]+::\s*[^\]]+\]|(?:\s|^)#[A-Za-z0-9_/-]+)/g;

  const parts = withoutComments.split(tokenRegex);

  return parts.map((part, idx) => {
    if (!part) return null;

    if (part.startsWith('![[') && part.endsWith(']]')) {
      const inner = part.slice(3, -2);
      const segments = inner.split('|').map((s) => s.trim());
      const target = segments[0];
      let caption = '';
      let widthPx: number | undefined;
      for (const seg of segments.slice(1)) {
        if (/^\d+(?:x\d+)?$/.test(seg)) {
          widthPx = parseInt(seg.split('x')[0], 10);
        } else if (seg) {
          caption = seg;
        }
      }
      const resolved = resolveMediaUrl(target, allPosts, vaultAssets);
      const srcUrl = resolved?.url || target;
      return (
        <span
          key={idx}
          style={widthPx ? { maxWidth: `${widthPx}px` } : undefined}
          className="my-4 block rounded-lg overflow-hidden border border-[#E2E8F0] dark:border-[#1E293B] bg-[#E2E8F0] dark:bg-[#1E293B]"
        >
          <ImageWithFallback
            src={srcUrl}
            alt={caption || target}
            mimeType={resolved?.mimeType}
            controls={true}
            className="w-full h-auto max-h-[520px] object-cover"
          />
          {caption && (
            <span className="block px-3 py-1.5 text-xs font-serif-prose italic text-[#64748B] dark:text-[#94A3B8] text-center bg-[#F8FAFC] dark:bg-[#111A2E]">
              {toPersianDigits(caption)}
            </span>
          )}
        </span>
      );
    }

    if (part.startsWith('![') && part.includes('](') && part.endsWith(')')) {
      const m = part.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
      if (m) {
        const alt = m[1].trim();
        const rawUrl = m[2].trim();
        const resolved = resolveMediaUrl(rawUrl, allPosts, vaultAssets);
        return (
          <span
            key={idx}
            className="my-4 block rounded-lg overflow-hidden border border-[#E2E8F0] dark:border-[#1E293B] bg-[#E2E8F0] dark:bg-[#1E293B]"
          >
            <ImageWithFallback
              src={resolved?.url || rawUrl}
              alt={alt || rawUrl}
              mimeType={resolved?.mimeType}
              controls={true}
              className="w-full h-auto max-h-[520px] object-cover"
            />
            {alt && (
              <span className="block px-3 py-1.5 text-xs font-serif-prose italic text-[#64748B] dark:text-[#94A3B8] text-center bg-[#F8FAFC] dark:bg-[#111A2E]">
                {toPersianDigits(alt)}
              </span>
            )}
          </span>
        );
      }
    }

    if (part.startsWith('[[') && part.endsWith(']]')) {
      const inner = part.slice(2, -2);
      const [target, alias] = inner.split('|');
      const cleanTarget = target.trim();

      if (
        /\.(png|jpe?g|webp|gif|svg|avif|bmp|mp4|webm|mov|m4v|ogv|mkv|avi|mp3|wav|ogg|m4a)$/i.test(
          cleanTarget
        )
      ) {
        const resolved = resolveMediaUrl(cleanTarget, allPosts, vaultAssets);
        if (resolved) {
          return (
            <span
              key={idx}
              className="my-4 block rounded-lg overflow-hidden border border-[#E2E8F0] dark:border-[#1E293B] bg-[#E2E8F0] dark:bg-[#1E293B]"
            >
              <ImageWithFallback
                src={resolved.url}
                alt={(alias || cleanTarget).trim()}
                mimeType={resolved.mimeType}
                controls={true}
                className="w-full h-auto max-h-[520px] object-cover"
              />
            </span>
          );
        }
      }

      return (
        <WikiLinkToken
          key={idx}
          targetTitle={cleanTarget}
          displayLabel={(alias || target).trim()}
          allPosts={allPosts}
          onNavigatePost={onNavigatePost}
        />
      );
    }

    if (part.startsWith('[') && part.includes('](') && part.endsWith(')')) {
      const m = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (m) {
        return (
          <a
            key={idx}
            href={m[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#1E40AF] dark:text-[#38BDF8] underline underline-offset-3 decoration-[#1E40AF]/50 hover:decoration-[#1E40AF]"
          >
            <bdi>{toPersianDigits(m[1])}</bdi>
          </a>
        );
      }
    }

    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          dir="ltr"
          style={{ unicodeBidi: 'isolate' }}
          className="px-1.5 py-0.5 rounded bg-[#E2E8F0] dark:bg-[#1E293B] font-mono text-[0.85em] text-[#1E40AF] dark:text-[#38BDF8] inline-block align-baseline"
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    if (part.startsWith('$') && part.endsWith('$') && part.length > 2) {
      return (
        <span
          key={idx}
          dir="ltr"
          style={{ unicodeBidi: 'isolate' }}
          className="px-1.5 py-0.5 rounded bg-[#F1F5F9] dark:bg-[#111A2E] font-serif-display italic text-[#0F172A] dark:text-[#F1F5F9] border border-[#E2E8F0] dark:border-[#1E293B] inline-block align-baseline"
          title={part}
        >
          {formatLatexTokens(part.slice(1, -1))}
        </span>
      );
    }

    if (part.startsWith('***') && part.endsWith('***') && part.length > 6) {
      return (
        <strong key={idx} className="font-semibold italic text-[#0F172A] dark:text-[#F8FAFC]">
          {toPersianDigits(part.slice(3, -3))}
        </strong>
      );
    }

    if (
      ((part.startsWith('**') && part.endsWith('**')) ||
        (part.startsWith('__') && part.endsWith('__'))) &&
      part.length > 4
    ) {
      return (
        <strong key={idx} className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
          {toPersianDigits(part.slice(2, -2))}
        </strong>
      );
    }

    if (part.startsWith('~~') && part.endsWith('~~') && part.length > 4) {
      return (
        <del key={idx} className="line-through text-[#64748B] dark:text-[#94A3B8]">
          {toPersianDigits(part.slice(2, -2))}
        </del>
      );
    }

    if (part.startsWith('==') && part.endsWith('==') && part.length > 4) {
      return (
        <mark
          key={idx}
          className="px-1 py-0.5 rounded-xs bg-[#EAB308]/25 dark:bg-[#EAB308]/30 text-[#0F172A] dark:text-[#F8FAFC]"
        >
          {toPersianDigits(part.slice(2, -2))}
        </mark>
      );
    }

    if (
      ((part.startsWith('*') && part.endsWith('*')) ||
        (part.startsWith('_') && part.endsWith('_'))) &&
      part.length > 2
    ) {
      return <em key={idx}>{toPersianDigits(part.slice(1, -1))}</em>;
    }

    if (part.startsWith('[^') && part.endsWith(']')) {
      return (
        <sup
          key={idx}
          className=" text-[11px] text-[#1E40AF] dark:text-[#38BDF8] ml-0.5 font-semibold"
        >
          [{toPersianDigits(part.slice(2, -1))}]
        </sup>
      );
    }

    if (part.startsWith('[') && part.endsWith(']') && part.includes('::')) {
      const [k, v] = part.slice(1, -1).split('::');
      return (
        <span
          key={idx}
          className=" text-xs text-[#64748B] border-b border-[#E2E8F0] dark:border-[#1E293B] mx-0.5"
        >
          {toPersianDigits(k.trim())}: {toPersianDigits(v.trim())}
        </span>
      );
    }

    if (/^(?:\s|^)#[A-Za-z0-9_/-]+$/.test(part)) {
      const leadingSpace = part.startsWith(' ') ? ' ' : '';
      const tagText = part.trim();
      return (
        <React.Fragment key={idx}>
          {leadingSpace}
          <bdi
            dir="ltr"
            style={{ unicodeBidi: 'isolate' }}
            className="font-sans-ui text-[0.88em] text-[#1E40AF] dark:text-[#38BDF8] font-medium inline-block"
          >
            {tagText}
          </bdi>
        </React.Fragment>
      );
    }

    return (
      <React.Fragment key={idx}>
        {renderTextWithReaderHighlights(
          part,
          readerNotes,
          onUpdateReaderNote,
          onDeleteReaderNote
        )}
      </React.Fragment>
    );
  });
}

export const BlockRenderer: React.FC<BlockRendererProps> = ({
  blocks,
  allPosts,
  onNavigatePost,
  documentDirection = 'LTR',
  justifyParagraphs = false,
  enableDropCap = true,
  vaultAssets,
  readerNotes,
  highlightedBlockId,
  onUpdateReaderNote,
  onDeleteReaderNote,
}) => {
  let firstParagraphRendered = false;
  const renderContent = (content: string) =>
    renderInlineObsidianContent(
      content,
      allPosts,
      onNavigatePost,
      vaultAssets,
      readerNotes,
      onUpdateReaderNote,
      onDeleteReaderNote
    );

  const renderSingleBlock = (block: PlateBlock, blockDir: 'rtl' | 'ltr', alignClass: string) => {
    const headingAlignClass =
      block.align === 'center'
        ? 'text-center'
        : block.align === 'left'
        ? 'text-left'
        : block.align === 'right'
        ? 'text-right'
        : 'text-start';

    switch (block.type) {
      case 'h1':
        return (
          <h1
            dir={blockDir}
            className={`text-3xl sm:text-4xl lg:text-[40px] font-serif-display font-black text-[#0F172A] dark:text-[#F8FAFC] tracking-tight pt-7 pb-2 leading-tight ${headingAlignClass}`}
          >
            {renderContent(block.content)}
          </h1>
        );

      case 'h2':
        return (
          <h2
            dir={blockDir}
            className={`text-2xl sm:text-[30px] font-serif-display font-extrabold text-[#0F172A] dark:text-[#F8FAFC] tracking-tight pt-6 pb-2 border-b border-[#E2E8F0] dark:border-[#1E293B] leading-snug ${headingAlignClass}`}
          >
            {renderContent(block.content)}
          </h2>
        );

      case 'h3':
        return (
          <h3
            dir={blockDir}
            className={`text-xl sm:text-2xl font-serif-display font-bold text-[#0F172A] dark:text-[#F1F5F9] pt-4 pb-1 leading-snug ${headingAlignClass}`}
          >
            {renderContent(block.content)}
          </h3>
        );

      case 'h4':
        return (
          <h4
            dir={blockDir}
            className={`text-lg sm:text-xl font-serif-display font-bold text-[#1E293B] dark:text-[#E2E8F0] pt-3 pb-1 leading-snug ${headingAlignClass}`}
          >
            {renderContent(block.content)}
          </h4>
        );

      case 'h5':
        return (
          <h5
            dir={blockDir}
            className={`text-base font-serif-display font-semibold text-[#334155] dark:text-[#CBD5E1] pt-2 leading-snug ${headingAlignClass}`}
          >
            {renderContent(block.content)}
          </h5>
        );

      case 'h6':
        return (
          <h6
            dir={blockDir}
            className={`text-sm font-serif-display font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8] pt-1.5 leading-snug ${headingAlignClass}`}
          >
            {renderContent(block.content)}
          </h6>
        );

      case 'blockquote':
        return (
          <blockquote
            dir={blockDir}
            className="my-8 py-5 px-6 border-y border-[#E2E8F0] dark:border-[#1E293B] bg-[#F1F5F9]/50 dark:bg-[#111A2E]/50 text-xl sm:text-2xl font-serif-display italic text-[#0F172A] dark:text-[#F1F5F9] text-center leading-relaxed"
          >
            {renderContent(block.content)}
          </blockquote>
        );

      case 'callout': {
        const variant = block.calloutVariant || 'note';
        const IconComponent =
          variant === 'warning' || variant === 'danger'
            ? AlertTriangle
            : variant === 'tip'
            ? Lightbulb
            : variant === 'success'
            ? CheckCircle2
            : variant === 'bug'
            ? Bug
            : variant === 'example'
            ? Sparkles
            : variant === 'quote'
            ? Quote
            : variant === 'info'
            ? Info
            : BookOpen;

        return (
          <div
            dir={blockDir}
            className="my-6 p-5 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F1F5F9] dark:bg-[#111A2E] font-sans-ui"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-[#1E40AF] dark:text-[#38BDF8] mb-1.5">
              <IconComponent className="w-4 h-4 shrink-0" />
              <span>{toPersianDigits(block.calloutTitle || t('block.callout.default_title'))}</span>
            </div>
            <div className="text-sm text-[#1E293B] dark:text-[#E2E8F0] leading-relaxed">
              {renderContent(block.content)}
            </div>
          </div>
        );
      }

      case 'media-group':
        return <MediaGroupGrid items={block.mediaItems || []} />;

      case 'media': {
        const widthPct = block.mediaWidth || 100;
        const mediaAlign = block.mediaAlign || 'center';
        const containerAlign =
          mediaAlign === 'left'
            ? 'mr-auto'
            : mediaAlign === 'right'
            ? 'ml-auto'
            : 'mx-auto';

        const resolved = resolveMediaUrl(block.mediaUrl || '', allPosts, vaultAssets);

        return (
          <figure
            style={{ width: `${Math.min(100, Math.max(25, widthPct))}%` }}
            className={`my-8 ${containerAlign}`}
          >
            <div className="overflow-hidden rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-[#E2E8F0] dark:bg-[#1E293B]">
              <ImageWithFallback
                src={resolved?.url || block.mediaUrl || ''}
                alt={block.mediaAlt || block.mediaCaption || t('lightbox.archival_media')}
                mimeType={resolved?.mimeType}
                controls={true}
                className="w-full h-auto object-cover"
              />
            </div>
            {(block.mediaCaption || block.content) && (
              <figcaption className="mt-2.5 text-xs font-serif-prose italic text-[#64748B] dark:text-[#94A3B8] text-center">
                {toPersianDigits(block.mediaCaption || block.content)}
              </figcaption>
            )}
          </figure>
        );
      }

      case 'table': {
        const rows = block.tableRows || [];
        if (rows.length === 0) return null;
        const headerRow = rows[0];
        const bodyRows = rows.slice(1);
        return (
          <div className="my-6 overflow-x-auto rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] font-sans-ui">
            <table className="w-full text-right border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] dark:border-[#1E293B] bg-[#F1F5F9] dark:bg-[#111A2E]">
                  {headerRow.map((cell, cIdx) => (
                    <th
                      key={cIdx}
                      className="py-2.5 px-4 font-semibold text-[#0F172A] dark:text-[#F1F5F9]"
                    >
                      {renderInlineObsidianContent(cell, allPosts, onNavigatePost, vaultAssets)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                {bodyRows.map((row, rIdx) => (
                  <tr
                    key={rIdx}
                    className="hover:bg-[#F1F5F9]/50 dark:hover:bg-[#111A2E]/50 transition-colors"
                  >
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className="py-2.5 px-4  text-[#1E293B] dark:text-[#E2E8F0]"
                      >
                        {renderInlineObsidianContent(cell, allPosts, onNavigatePost, vaultAssets)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }

      case 'math':
        return <MathEquationBlock latex={block.content} />;

      case 'mermaid':
        return <MermaidDiagramBlock code={block.content} />;

      case 'code':
        return (
          <div
            dir="ltr"
            style={{ unicodeBidi: 'isolate' }}
            className="my-5 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-[#0F172A] text-[#F1F5F9] p-4 overflow-x-auto text-left font-mono"
          >
            {block.language && (
              <div className="text-[11px] text-[#94A3B8] mb-2 font-mono">
                {block.language}
              </div>
            )}
            <pre className="text-xs font-mono leading-relaxed">
              <code>{block.content}</code>
            </pre>
          </div>
        );

      case 'ul': {
        const items: { text: string; checked?: boolean }[] =
          block.listItems && block.listItems.length > 0
            ? block.listItems
            : block.content
                .split('\n')
                .filter(Boolean)
                .map((txt) => ({ text: txt }));
        return (
          <ul dir={blockDir} className="space-y-2 my-4 pr-5 list-disc">
            {items.map((item, idx) => (
              <li key={idx} className="leading-relaxed">
                {typeof item.checked === 'boolean' ? (
                  <span className="inline-flex items-center gap-2">
                    {item.checked ? (
                      <CheckSquare className="w-4 h-4 text-[#1E40AF] dark:text-[#38BDF8] shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-[#64748B] shrink-0" />
                    )}
                    <span className={item.checked ? 'line-through opacity-75' : ''}>
                      {renderContent(item.text)}
                    </span>
                  </span>
                ) : (
                  renderContent(item.text)
                )}
              </li>
            ))}
          </ul>
        );
      }

      case 'ol': {
        const items =
          block.listItems && block.listItems.length > 0
            ? block.listItems
            : block.content
                .split('\n')
                .filter(Boolean)
                .map((txt) => ({ text: txt }));
        return (
          <ol
            dir={blockDir}
            className="space-y-2 my-4 pr-5 list-decimal "
          >
            {items.map((item, idx) => (
              <li key={idx} className="font-serif-prose leading-relaxed">
                {renderContent(item.text)}
              </li>
            ))}
          </ol>
        );
      }

      case 'divider':
        return (
          <hr className="my-10 border-t border-[#E2E8F0] dark:border-[#1E293B]" />
        );

      default: {
        const isFirst = !firstParagraphRendered && enableDropCap && blockDir === 'ltr';
        if (!firstParagraphRendered) {
          firstParagraphRendered = true;
        }
        return (
          <p
            dir={blockDir}
            className={`${isFirst ? 'editorial-dropcap' : ''} ${alignClass}`}
          >
            {renderContent(block.content)}
          </p>
        );
      }
    }
  };

  return (
    <div
      dir={documentDirection === 'RTL' ? 'rtl' : 'ltr'}
      className="space-y-6 font-serif-prose text-[17px] leading-[1.88] text-[#1E293B] dark:text-[#E2E8F0]"
    >
      {blocks.map((block) => {
        const blockDir =
          block.direction === 'RTL'
            ? 'rtl'
            : block.direction === 'LTR'
            ? 'ltr'
            : documentDirection === 'RTL'
            ? 'rtl'
            : 'ltr';

        const isHeading = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(block.type);
        const alignClass =
          isHeading
            ? block.align === 'center'
              ? 'text-center'
              : block.align === 'left'
              ? 'text-left'
              : block.align === 'right'
              ? 'text-right'
              : 'text-start'
            : block.justify || justifyParagraphs
            ? 'text-justify'
            : block.align === 'center'
            ? 'text-center'
            : block.align === 'left'
            ? 'text-left'
            : block.align === 'right'
            ? 'text-right'
            : '';

        const isTargetHighlighted = highlightedBlockId === block.id;

        return (
          <div
            key={block.id}
            id={`folio-block-${block.id}`}
            data-block-id={block.id}
            data-block-type={block.type}
            className={`scroll-mt-24 transition-all duration-500 ${
              isTargetHighlighted
                ? 'ring-2 ring-[#1E40AF] dark:ring-[#38BDF8] bg-[#CA8A04]/15 dark:bg-[#EAB308]/20 rounded-xl px-3.5 py-2 -mx-3.5 shadow-[0_0_24px_rgba(30,64,175,0.18)]'
                : ''
            }`}
          >
            {renderSingleBlock(block, blockDir, alignClass)}
          </div>
        );
      })}
    </div>
  );
};
