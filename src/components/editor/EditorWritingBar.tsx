import React, { useState } from 'react';
import { Undo2, Redo2, Maximize2, Minimize2, ListTree } from 'lucide-react';
import type { EditorDocumentStats, EditorOutlineItem } from '../../lib/editorDocumentEngine';
import { t, toPersianDigits } from '../../lib/i18n';
import { Button } from '../ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { Separator } from '../ui/separator';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';

export interface EditorWritingBarProps {
  canUndo: boolean;
  canRedo: boolean;
  isLockedByOther: boolean;
  focusMode: boolean;
  stats: EditorDocumentStats;
  outline: EditorOutlineItem[];
  onUndo: () => void;
  onRedo: () => void;
  onToggleFocusMode: () => void;
  onJumpToBlock: (blockId: string) => void;
}

export const EditorWritingBar: React.FC<EditorWritingBarProps> = ({
  canUndo,
  canRedo,
  isLockedByOther,
  focusMode,
  stats,
  outline,
  onUndo,
  onRedo,
  onToggleFocusMode,
  onJumpToBlock,
}) => {
  const [outlineOpen, setOutlineOpen] = useState(false);

  return (
    <div
      className="flex flex-wrap items-center justify-between gap-3 py-2 border-t border-border/70 mt-2 text-xs font-sans-ui"
      data-testid="editor-writing-bar"
    >
      {/* Interactive Writing Ergonomics Controls */}
      <div className="flex items-center gap-1.5">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="outline"
              size="iconSm"
              onClick={onUndo}
              disabled={!canUndo || isLockedByOther}
              aria-label={t('plate.history.undo')}
            >
              <Undo2 className="w-3.5 h-3.5" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{t('plate.history.undo')}</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="outline"
              size="iconSm"
              onClick={onRedo}
              disabled={!canRedo || isLockedByOther}
              aria-label={t('plate.history.redo')}
            >
              <Redo2 className="w-3.5 h-3.5" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{t('plate.history.redo')}</TooltipContent>
        </Tooltip>

        <Separator orientation="vertical" className="h-4 mx-1" />

        {/* Live Document Outline Popover */}
        <Popover open={outlineOpen} onOpenChange={setOutlineOpen}>
          <PopoverTrigger asChild>
            <Button
              variant={outlineOpen ? 'subtlePrimary' : 'outline'}
              size="sm"
              className="gap-1.5 px-2.5"
            >
              <ListTree className="w-3.5 h-3.5" />
              <span>{t('plate.outline.button')}</span>
              {outline.length > 0 && (
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  ({toPersianDigits(outline.length)})
                </span>
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-72 max-h-72 overflow-y-auto p-2 space-y-0.5">
            {outline.length === 0 ? (
              <p className="px-3 py-3 text-xs text-muted-foreground leading-relaxed">
                {t('plate.outline.empty')}
              </p>
            ) : (
              outline.map((item) => (
                <button
                  key={item.blockId}
                  type="button"
                  onClick={() => {
                    setOutlineOpen(false);
                    onJumpToBlock(item.blockId);
                  }}
                  className={`w-full text-right px-2.5 py-2 rounded-lg text-xs hover:bg-surface-alt/70 transition-colors flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    item.level === 1
                      ? 'font-serif-display font-bold text-foreground'
                      : item.level === 2
                        ? 'pr-5 font-medium text-text-secondary'
                        : 'pr-8 text-muted-foreground'
                  }`}
                >
                  <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                    H{item.level}
                  </span>
                  <span className="truncate">{item.text}</span>
                </button>
              ))
            )}
          </PopoverContent>
        </Popover>

        {/* Focus / Zen Writing Mode Toggle */}
        <Button
          variant={focusMode ? 'default' : 'outline'}
          size="sm"
          onClick={onToggleFocusMode}
          aria-pressed={focusMode}
          className="gap-1.5 px-2.5"
        >
          {focusMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          <span>{focusMode ? t('plate.focus_mode.exit') : t('plate.focus_mode.enter')}</span>
        </Button>
      </div>

      {/* Quiet Unboxed Editorial Metrics (Zero Pills) */}
      <div className="flex items-center gap-2 text-[11px] text-muted-foreground tabular-nums">
        <span>{t('plate.stats.words', { count: toPersianDigits(stats.wordCount) })}</span>
        <span aria-hidden="true">·</span>
        <span>{t('plate.stats.blocks', { count: toPersianDigits(stats.blockCount) })}</span>
        <span aria-hidden="true">·</span>
        <span>
          {t('plate.stats.reading_time', {
            minutes: toPersianDigits(stats.readingTimeMinutes),
          })}
        </span>
      </div>
    </div>
  );
};
