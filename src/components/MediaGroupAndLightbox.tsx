import React, { useState, useEffect } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  X,
  Maximize2,
  Grid,
  Image as ImageIcon,
  Play,
  Volume2,
} from 'lucide-react';
import type { MediaGroupItem } from '../types/folio';
import { isAudioMedia, isVideoMedia } from '../lib/utils';
import { t, toPersianDigits } from '../lib/i18n';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from './ui/dialog';
import { Button } from './ui/button';
import { Input } from './ui/input';

interface MediaGroupGridProps {
  items: MediaGroupItem[];
  editable?: boolean;
  onRemoveItem?: (itemId: string) => void;
  onUpdateCaption?: (itemId: string, caption: string) => void;
  onAddMediaToGroup?: () => void;
}

export const ImageWithFallback: React.FC<{
  src: string;
  alt: string;
  mimeType?: string;
  controls?: boolean;
  className?: string;
}> = ({ src, alt, mimeType, controls = true, className = '' }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[var(--outline-variant)] dark:bg-[var(--outline-variant)] text-[var(--text-muted)] dark:text-[var(--text-secondary)] p-6 text-center ${className}`}
      >
        <ImageIcon className="w-6 h-6 mb-2 opacity-60" />
        <span className="text-xs font-sans-ui line-clamp-2 max-w-[200px]">
          {alt || t('lightbox.archival_media')}
        </span>
      </div>
    );
  }

  if (isVideoMedia(src, mimeType)) {
    return (
      <div className={`relative bg-black flex items-center justify-center ${className}`}>
        <video
          src={src}
          controls={controls}
          playsInline
          preload="metadata"
          onError={() => setFailed(true)}
          className="w-full h-full object-contain"
        />
        {!controls && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/25 pointer-events-none">
            <div className="w-10 h-10 rounded-full bg-black/70 text-white flex items-center justify-center border border-white/25">
              <Play className="w-4 h-4 fill-white ml-0.5" />
            </div>
          </div>
        )}
      </div>
    );
  }

  if (isAudioMedia(src, mimeType)) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-3 bg-[var(--surface-container-low)] dark:bg-[var(--surface-container-low)] p-6 ${className}`}
      >
        <Volume2 className="w-6 h-6 text-[var(--primary)] dark:text-[var(--primary)]" />
        <span className="text-xs font-sans-ui text-[var(--text-secondary)] dark:text-[var(--text-secondary)] truncate max-w-xs">
          {alt}
        </span>
        <audio src={src} controls className="w-full max-w-md" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};

export const MediaGroupGrid: React.FC<MediaGroupGridProps> = ({
  items,
  editable = false,
  onRemoveItem,
  onUpdateCaption,
  onAddMediaToGroup,
}) => {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  useEffect(() => {
    if (lightboxIndex === null) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        setLightboxIndex((prev) => (prev !== null ? (prev + 1) % items.length : null));
      }
      if (e.key === 'ArrowLeft') {
        setLightboxIndex((prev) =>
          prev !== null ? (prev - 1 + items.length) % items.length : null
        );
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightboxIndex, items.length]);

  if (!items || items.length === 0) return null;

  const visibleItems = items.slice(0, 4);
  const extraCount = items.length > 4 ? items.length - 4 : 0;

  const getGridLayoutClass = (count: number) => {
    if (count === 1) return 'grid-cols-1';
    if (count === 2) return 'grid-cols-1 sm:grid-cols-2';
    if (count === 3) return 'grid-cols-1 sm:grid-cols-3';
    return 'grid-cols-2';
  };

  return (
    <div className="my-8 select-none">
      {/* Grid Header Bar */}
      <div className="flex items-center justify-between mb-2.5 text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] font-sans-ui">
        <div className="flex items-center gap-2">
          <Grid className="w-3.5 h-3.5 text-[var(--primary)] dark:text-[var(--primary)]" />
          <span>{t('lightbox.gallery_title')}</span>
          <span aria-hidden="true">•</span>
          <span className="">
            {t('lightbox.items_count', { count: items.length })}
          </span>
          {extraCount > 0 && (
            <>
              <span aria-hidden="true">•</span>
              <span>{t('lightbox.extra_in_lightbox', { count: extraCount })}</span>
            </>
          )}
        </div>
        <div className="flex items-center gap-2">
          {editable && onAddMediaToGroup && (
            <Button variant="link" size="xs" onClick={onAddMediaToGroup}>
              {t('lightbox.add_to_grid')}
            </Button>
          )}
          <Button variant="ghost" size="xs" onClick={() => setLightboxIndex(0)} className="gap-1">
            <Maximize2 className="w-3 h-3" />
            <span>{t('lightbox.open_lightbox')}</span>
          </Button>
        </div>
      </div>

      {/* 4-Cell Maximum Responsive Grid */}
      <div
        className={`grid ${getGridLayoutClass(visibleItems.length)} gap-2.5 p-2.5 rounded-lg border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-low)]/60 dark:bg-[var(--surface-container-low)]/60`}
      >
        {visibleItems.map((item, idx) => {
          const isLastCellWithOverflow = idx === 3 && extraCount > 0;
          return (
            <div
              key={item.id || idx}
              className="group relative overflow-hidden rounded-md border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--outline-variant)] dark:bg-[var(--outline-variant)] aspect-[4/3] cursor-pointer"
              onClick={() => setLightboxIndex(idx)}
            >
              <ImageWithFallback
                src={item.url}
                alt={item.alt || item.caption}
                mimeType={item.mimeType}
                controls={false}
                className="w-full h-full object-cover transition-transform duration-200 ease-out group-hover:scale-[1.02]"
              />

              {/* Subtle bottom scrim with caption preview */}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent p-3 opacity-0 group-hover:opacity-100 transition-opacity duration-150">
                <p className="text-xs text-white/95 font-serif-prose italic line-clamp-1">
                  {toPersianDigits(
                    item.caption || item.originalName || t('lightbox.image_num', { num: idx + 1 })
                  )}
                </p>
              </div>

              {/* +N Collapse Overlay on the 4th cell when > 4 items exist */}
              {isLastCellWithOverflow && (
                <div className="absolute inset-0 bg-[var(--surface-container-lowest)]/70 backdrop-blur-[2px] flex flex-col items-center justify-center text-white transition-colors group-hover:bg-[var(--surface-container-lowest)]/80">
                  <span className="text-2xl sm:text-3xl font-serif-display font-semibold tracking-tight ">
                    +{toPersianDigits(extraCount)}
                  </span>
                  <span className="text-xs tracking-wide text-white/80 mt-1 font-sans-ui">
                    {t('lightbox.more_images_label')}
                  </span>
                </div>
              )}

              {/* Remove button in editor mode */}
              {editable && onRemoveItem && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveItem(item.id);
                  }}
                  title={t('common.delete')}
                  className="absolute top-2 right-2 z-10 w-6 h-6 rounded bg-black/70 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Editable Captions List in Editor Mode */}
      {editable && onUpdateCaption && (
        <div className="mt-2 space-y-1.5 bg-surface/60 p-2.5 rounded-lg border border-border">
          <div className="text-[11px] text-muted-foreground font-sans-ui mb-1">
            {t('lightbox.editor_captions_hint', { count: items.length })}
          </div>
          {items.map((it, i) => (
            <div key={it.id || i} className="flex items-center gap-2 text-xs">
              <span className="text-muted-foreground w-16 shrink-0">
                {t('lightbox.image_num', { num: i + 1 })}
              </span>
              <Input
                value={it.caption}
                onChange={(e) => onUpdateCaption(it.id, e.target.value)}
                placeholder={t('lightbox.caption_placeholder')}
                className="flex-1 h-8 text-xs text-right"
              />
              {onRemoveItem && items.length > 1 && (
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => onRemoveItem(it.id)}
                  className="text-muted-foreground hover:text-destructive"
                >
                  {t('common.delete')}
                </Button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Full-Screen Lightbox Dialog with Caption Text & Bottom Media Rail */}
      <Dialog
        open={lightboxIndex !== null && Boolean(items[lightboxIndex])}
        onOpenChange={(open) => {
          if (!open) setLightboxIndex(null);
        }}
      >
        {lightboxIndex !== null && items[lightboxIndex] && (
          <DialogContent
            hideCloseButton
            className="inset-0 left-0 top-0 translate-x-0 translate-y-0 w-screen h-screen max-w-none rounded-none border-0 bg-[var(--surface-container-lowest)]/95 backdrop-blur-md flex flex-col justify-between p-4 sm:p-6 shadow-none"
          >
            <DialogTitle className="sr-only">{t('lightbox.archival_media')}</DialogTitle>
            <DialogDescription className="sr-only">
              {toPersianDigits(
                items[lightboxIndex].caption ||
                  items[lightboxIndex].originalName ||
                  t('lightbox.archival_media')
              )}
            </DialogDescription>

            {/* Top Bar */}
            <div className="flex items-center justify-between text-white/80 max-w-6xl w-full mx-auto">
              <div className="flex items-center gap-3 text-xs font-sans-ui">
                <span className="text-white font-medium tabular-nums">
                  {t('lightbox.image_counter', {
                    current: lightboxIndex + 1,
                    total: items.length,
                  })}
                </span>
                <span aria-hidden="true" className="text-white/30">
                  •
                </span>
                <span className="text-white/70 truncate max-w-md">
                  {toPersianDigits(
                    items[lightboxIndex].originalName || t('lightbox.archival_media')
                  )}
                </span>
              </div>
              <Button
                variant="ghost"
                onClick={() => setLightboxIndex(null)}
                aria-label={t('common.close')}
                className="min-h-[44px] min-w-[44px] px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white hover:text-white focus-visible:ring-white"
              >
                <span>{t('common.close')}</span>
                <X className="w-3.5 h-3.5" />
              </Button>
            </div>

            {/* Center Media Stage + Prev/Next Controls */}
            <div className="relative flex-1 flex flex-col items-center justify-center my-4 max-w-5xl w-full mx-auto overflow-hidden">
              <div className="relative w-full flex items-center justify-center max-h-[62vh]">
                {items.length > 1 && (
                  <Button
                    variant="ghost"
                    size="iconTouch"
                    onClick={() =>
                      setLightboxIndex((lightboxIndex - 1 + items.length) % items.length)
                    }
                    aria-label={t('common.prev_page')}
                    className="absolute left-2 sm:left-4 z-10 w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-black/60 hover:bg-black/85 border border-white/15 text-white hover:text-white active:scale-95 focus-visible:ring-white"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </Button>
                )}

                <ImageWithFallback
                  src={items[lightboxIndex].url}
                  alt={items[lightboxIndex].alt || items[lightboxIndex].caption}
                  mimeType={items[lightboxIndex].mimeType}
                  controls={true}
                  className="max-h-[60vh] max-w-full w-auto object-contain rounded shadow-2xl border border-white/10"
                />

                {items.length > 1 && (
                  <Button
                    variant="ghost"
                    size="iconTouch"
                    onClick={() => setLightboxIndex((lightboxIndex + 1) % items.length)}
                    aria-label={t('common.next_page')}
                    className="absolute right-2 sm:right-4 z-10 w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-black/60 hover:bg-black/85 border border-white/15 text-white hover:text-white active:scale-95 focus-visible:ring-white"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </Button>
                )}
              </div>

              {/* Caption Text Below Active Media */}
              <div className="mt-4 max-w-2xl text-center px-4">
                <p className="text-sm sm:text-base font-serif-prose italic text-[var(--surface-container-low)] leading-relaxed">
                  {toPersianDigits(
                    items[lightboxIndex].caption ||
                      items[lightboxIndex].alt ||
                      t('lightbox.image_num', { num: lightboxIndex + 1 })
                  )}
                </p>
              </div>
            </div>

            {/* Bottom Media Rail */}
            <div className="max-w-4xl w-full mx-auto pt-3 border-t border-white/15">
              <div className="flex items-center justify-center gap-2 overflow-x-auto py-1">
                {items.map((railItem, idx) => {
                  const isActive = idx === lightboxIndex;
                  return (
                    <button
                      key={railItem.id || idx}
                      type="button"
                      onClick={() => setLightboxIndex(idx)}
                      className={`relative group shrink-0 w-16 h-12 sm:w-20 sm:h-14 rounded overflow-hidden border transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                        isActive
                          ? 'border-[var(--primary)] ring-2 ring-[var(--primary)]/70 opacity-100 scale-105'
                          : 'border-white/20 opacity-50 hover:opacity-85'
                      }`}
                    >
                      <ImageWithFallback
                        src={railItem.url}
                        alt={railItem.caption || t('lightbox.image_num', { num: idx + 1 })}
                        mimeType={railItem.mimeType}
                        controls={false}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute bottom-0.5 right-1 text-[10px] text-white bg-black/60 px-1 rounded tabular-nums">
                        {toPersianDigits(idx + 1)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
};
