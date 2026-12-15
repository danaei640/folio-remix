import React from 'react';
import type {
  MediaAssetRecord,
  PlateBlock,
  PostFieldValueMap,
  PostRecord,
  TextDirection,
} from '../../types/folio';
import { BlockRenderer, renderInlineObsidianContent } from '../BlockRenderer';
import { ImageWithFallback } from '../MediaGroupAndLightbox';
import { t, toPersianDigits } from '../../lib/i18n';

export interface EditorPreviewPaneProps {
  title: string;
  coverImage: string;
  direction: TextDirection;
  justifyParagraphs: boolean;
  blocks: PlateBlock[];
  fields: PostFieldValueMap;
  selectedTags: string[];
  allPosts: PostRecord[];
  vaultAssets: MediaAssetRecord[];
  onNavigatePost: (postId: string) => void;
}

export const EditorPreviewPane: React.FC<EditorPreviewPaneProps> = ({
  title,
  coverImage,
  direction,
  justifyParagraphs,
  blocks,
  fields,
  selectedTags,
  allPosts,
  vaultAssets,
  onNavigatePost,
}) => {
  return (
    <div className="pt-2" dir={direction === 'RTL' ? 'rtl' : 'ltr'}>
      {coverImage && (
        <div className="mb-8 rounded-xl overflow-hidden border border-[#E2E8F0] dark:border-[#1E293B]">
          <ImageWithFallback
            src={coverImage}
            alt={title}
            controls={true}
            className="w-full max-h-[420px] object-cover"
          />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 mb-3 text-xs font-sans-ui text-[#475569] dark:text-[#94A3B8]">
        <span className="text-[#1E40AF] dark:text-[#38BDF8] font-semibold">
          {String(fields.type || selectedTags[0] || t('app.new_post.default_type'))}
        </span>
        {fields.subSubtitle && (
          <>
            <span aria-hidden="true">·</span>
            <span className="font-serif-display font-semibold">
              {String(fields.subSubtitle)}
            </span>
          </>
        )}
      </div>

      <h1 className="text-3xl sm:text-5xl font-serif-display font-black text-[#0F172A] dark:text-[#F1F5F9] mb-3 leading-tight text-balance">
        {title}
      </h1>

      {fields.subtitle && (
        <p className="text-xl sm:text-2xl font-serif-display font-bold text-[#334155] dark:text-[#CBD5E1] mb-6 leading-relaxed">
          {String(fields.subtitle)}
        </p>
      )}

      {(fields.abstract || fields.description) && (
        <div className="mb-8 p-4 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F1F5F9]/70 dark:bg-[#111A2E] font-serif-prose text-base text-[#1E293B] dark:text-[#E2E8F0] leading-relaxed">
          <div className="text-[11px] font-medium text-[#1E40AF] dark:text-[#38BDF8] mb-1 font-sans-ui">
            {t('reader.abstract_heading')}
          </div>
          {String(fields.abstract || fields.description)}
        </div>
      )}

      <BlockRenderer
        blocks={blocks}
        allPosts={allPosts}
        onNavigatePost={onNavigatePost}
        documentDirection={direction}
        justifyParagraphs={justifyParagraphs}
        vaultAssets={vaultAssets}
      />

      {fields.resources && (
        <div className="mt-12 pt-6 border-t border-[#E2E8F0] dark:border-[#1E293B] font-sans-ui">
          <h3 className="text-xs font-semibold text-[#64748B] mb-3">
            {t('reader.resources_heading')}
          </h3>
          <ul className="space-y-1.5 text-xs text-[#475569] dark:text-[#94A3B8]">
            {String(fields.resources)
              .split(/\n|[·•]/)
              .map((r) => r.trim())
              .filter(Boolean)
              .map((item, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="text-[#1E40AF] dark:text-[#38BDF8] tabular-nums">
                    [{toPersianDigits(idx + 1)}]
                  </span>
                  <span>
                    {renderInlineObsidianContent(item, allPosts, onNavigatePost, vaultAssets)}
                  </span>
                </li>
              ))}
          </ul>
        </div>
      )}
    </div>
  );
};
