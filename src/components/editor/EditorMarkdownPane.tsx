import React from 'react';
import type { MediaAssetRecord, PlateBlock, PostFieldValueMap, TextDirection } from '../../types/folio';
import { parseObsidianMarkdown } from '../../lib/obsidianParser';
import { t } from '../../lib/i18n';
import { Button } from '../ui/button';
import { Textarea } from '../ui/textarea';

export interface EditorMarkdownPaneProps {
  rawMdDraft: string;
  currentTitle: string;
  isLockedByOther: boolean;
  vaultAssets: MediaAssetRecord[];
  onChangeRawMd: (next: string) => void;
  onApplyParsedMarkdown: (parsed: {
    title: string;
    blocks: PlateBlock[];
    direction: TextDirection;
    fieldsPatch: PostFieldValueMap;
    tags: string[];
  }) => void;
}

export const EditorMarkdownPane: React.FC<EditorMarkdownPaneProps> = ({
  rawMdDraft,
  currentTitle,
  isLockedByOther,
  vaultAssets,
  onChangeRawMd,
  onApplyParsedMarkdown,
}) => {
  const handleApply = () => {
    const resolvedAttachments = vaultAssets.map((a) => ({
      originalPath: a.originalName,
      basename: a.originalName,
      url: a.publicUrl,
      mediaAssetId: a.id,
      sha256Hash: a.sha256Hash,
      mimeType: a.mimeType,
    }));
    const parsed = parseObsidianMarkdown(rawMdDraft, currentTitle, resolvedAttachments);
    const fieldsPatch: PostFieldValueMap = {};
    for (const [k, v] of Object.entries(parsed.frontmatter)) {
      if (k === 'title' || k === 'tags' || k === 'cover') continue;
      if (!Array.isArray(v)) fieldsPatch[k] = v;
    }
    if (fieldsPatch.abstract) fieldsPatch.description = fieldsPatch.abstract;

    onApplyParsedMarkdown({
      title: parsed.title,
      blocks: parsed.blocks,
      direction: parsed.direction,
      fieldsPatch,
      tags: parsed.tags,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between border-b border-border pb-3">
        <h3 className="text-sm font-semibold text-foreground">{t('plate.mode.markdown')}</h3>
        <Button size="sm" disabled={isLockedByOther} onClick={handleApply}>
          {t('common.confirm')}
        </Button>
      </div>
      <Textarea
        rows={24}
        value={rawMdDraft}
        disabled={isLockedByOther}
        onChange={(e) => onChangeRawMd(e.target.value)}
        className="p-5 rounded-xl bg-surface/60 font-mono text-xs leading-relaxed"
      />
    </div>
  );
};
