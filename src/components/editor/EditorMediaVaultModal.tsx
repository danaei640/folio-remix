import React from 'react';
import { Upload, CheckCircle2 } from 'lucide-react';
import type { MediaAssetRecord } from '../../types/folio';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import { Button } from '../ui/button';
import { ImageWithFallback } from '../MediaGroupAndLightbox';
import { formatBytes } from '../../lib/utils';
import { t, toPersianDigits } from '../../lib/i18n';

export type EditorMediaModalTarget =
  | { mode: 'cover' }
  | { mode: 'single-block'; blockId: string }
  | { mode: 'media-group'; blockId: string }
  | { mode: 'new-media-group'; afterIndex: number }
  | { mode: 'inline-embed'; blockId: string; blockIndex: number };

export interface EditorMediaVaultModalProps {
  isOpen: boolean;
  target: EditorMediaModalTarget | null;
  vaultAssets: MediaAssetRecord[];
  selectedForGroup: string[];
  isUploadingMedia: boolean;
  fileUploadInputRef: React.RefObject<HTMLInputElement | null>;
  onClose: () => void;
  onUploadFiles: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onToggleGroupSelection: (assetId: string) => void;
  onSelectSingleAsset: (asset: MediaAssetRecord) => void;
  onConfirmMediaGroup: () => void;
}

export const EditorMediaVaultModal: React.FC<EditorMediaVaultModalProps> = ({
  isOpen,
  target,
  vaultAssets,
  selectedForGroup,
  isUploadingMedia,
  fileUploadInputRef,
  onClose,
  onUploadFiles,
  onToggleGroupSelection,
  onSelectSingleAsset,
  onConfirmMediaGroup,
}) => {
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-3xl p-0 gap-0">
        <DialogHeader className="px-6 py-4 flex flex-row items-center justify-between gap-4 space-y-0 pl-14">
          <div className="space-y-1">
            <DialogTitle>{t('editor.files.title')}</DialogTitle>
            <DialogDescription>{t('editor.files.subtitle')}</DialogDescription>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <input
              ref={fileUploadInputRef}
              type="file"
              accept="image/*,video/*,audio/*,.mp4,.webm,.mov,.m4v,.ogv,.mkv,.avi,.mp3,.wav,.ogg,.m4a,.pdf"
              multiple
              onChange={onUploadFiles}
              className="hidden"
            />
            <Button
              size="sm"
              disabled={isUploadingMedia}
              onClick={() => fileUploadInputRef.current?.click()}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>
                {isUploadingMedia ? t('common.loading') : t('editor.files.upload_btn')}
              </span>
            </Button>
          </div>
        </DialogHeader>

        <div className="p-6 max-h-[65vh] overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-3 bg-background">
          {vaultAssets.map((asset) => {
            const isSelected = selectedForGroup.includes(asset.id);
            return (
              <button
                type="button"
                key={asset.id}
                onClick={() => {
                  if (target?.mode === 'new-media-group') {
                    onToggleGroupSelection(asset.id);
                  } else {
                    onSelectSingleAsset(asset);
                  }
                }}
                className={`group relative text-right rounded-xl overflow-hidden border cursor-pointer transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  isSelected
                    ? 'border-[var(--primary)] dark:border-[var(--primary)] ring-2 ring-[var(--primary)] dark:ring-[var(--primary)]'
                    : 'border-border hover:border-[var(--primary)] dark:hover:border-[var(--primary)]'
                }`}
              >
                <div className="aspect-[4/3] bg-surface">
                  <ImageWithFallback
                    src={asset.publicUrl}
                    alt={asset.originalName}
                    mimeType={asset.mimeType}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-2 bg-surface">
                  <div className="text-xs font-medium truncate text-foreground" dir="ltr">
                    {asset.originalName}
                  </div>
                  <div className="text-[10px] text-muted-foreground truncate tabular-nums">
                    {formatBytes(asset.sizeBytes)}
                  </div>
                </div>
                {isSelected && (
                  <div className="absolute top-2 right-2 w-6 h-6 rounded-full bg-[var(--primary)] text-white flex items-center justify-center">
                    <CheckCircle2 className="w-4 h-4" />
                  </div>
                )}
              </button>
            );
          })}
        </div>

        <DialogFooter className="px-6 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-xs text-muted-foreground tabular-nums">
            {target?.mode === 'new-media-group' ? toPersianDigits(selectedForGroup.length) : ''}
          </span>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={onClose} aria-label={t('common.close')}>
              {t('common.close')}
            </Button>
            {target?.mode === 'new-media-group' && (
              <Button
                size="sm"
                disabled={selectedForGroup.length === 0}
                onClick={onConfirmMediaGroup}
              >
                {t('common.confirm')} ({toPersianDigits(selectedForGroup.length)})
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
