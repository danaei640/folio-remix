import React, { useState, useRef } from 'react';
import {
  FolderUp,
  FileText,
  Image as ImageIcon,
  Film,
  CheckCircle2,
  Sparkles,
  HardDrive,
  Loader2,
} from 'lucide-react';
import {
  parseObsidianMarkdown,
  type ResolvedAttachment,
} from '../lib/obsidianParser';
import type { PostRecord } from '../types/folio';
import {
  apiFetch,
  formatBytes,
  inferMimeTypeFromName,
  isVideoMedia,
  uploadMediaFileToMinio,
} from '../lib/utils';
import { t, toPersianDigits } from '../lib/i18n';
import { Button } from './ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';

interface ObsidianImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportComplete: (createdPost: PostRecord) => void;
}

interface StagedFolderFile {
  relativePath: string;
  name: string;
  size: number;
  mimeType: string;
  isMarkdown: boolean;
  textContent?: string;
  fileObject?: File;
  publicUrl?: string;
}

const buildSampleObsidianMarkdown = () => `---
title: "${t('obsidian.sample.title')}"
subtitle: "${t('obsidian.sample.subtitle')}"
type: "${t('obsidian.sample.type')}"
subSubtitle: "${t('obsidian.sample.subsubtitle')}"
abstract: "${t('obsidian.sample.abstract')}"
resources: "${t('obsidian.sample.resources')}"
readingTime: 8
issueDate: "2026-11-10"
issueNumber: 16
tags: ["${t('obsidian.sample.tag1')}", "${t('obsidian.sample.tag2')}", "${t('obsidian.sample.tag3')}"]
---

# ${t('obsidian.sample.title')}

${t('obsidian.sample.p1')}

> [!NOTE] ${t('obsidian.sample.callout_title')}
> ${t('obsidian.sample.callout_body')}

![[attachments/01-courtyard-colonnade.jpg|${t('obsidian.sample.cap1')}]]
![[attachments/02-stoneware-vessels.jpg|${t('obsidian.sample.cap2')}]]
![[attachments/03-botanical-herbarium.jpg|${t('obsidian.sample.cap3')}]]
![[attachments/04-monograph-spread.jpg|${t('obsidian.sample.cap4')}]]
![[attachments/05-cedar-reading-alcove.jpg|${t('obsidian.sample.cap5')}]]
![[attachments/06-limestone-shadow-study.jpg|${t('obsidian.sample.cap6')}]]

## ${t('obsidian.sample.h2')}

${t('obsidian.sample.p2')}

$$
DF = \\frac{E_{\\text{indoor}}}{E_{\\text{outdoor}}} \\cdot 100\\% \\approx 2.4\\%
$$

| ${t('obsidian.sample.th1')} | ${t('obsidian.sample.th2')} | ${t('obsidian.sample.th3')} | ${t('obsidian.sample.th4')} |
| --- | --- | --- | --- |
| ${t('obsidian.sample.tr1_c1')} | ${t('obsidian.sample.tr1_c2')} | ۲.۸٪ | ۱۸۰ |
| ${t('obsidian.sample.tr2_c1')} | ${t('obsidian.sample.tr2_c2')} | ۱.۹٪ | ۱۴۰ |
| ${t('obsidian.sample.tr3_c1')} | ${t('obsidian.sample.tr3_c2')} | ۳.۲٪ | ۲۱۰ |
`;

const SAMPLE_VAULT_ATTACHMENTS = [
  {
    relativePath: '05-Monastic-Scriptoria/attachments/01-courtyard-colonnade.jpg',
    name: '01-courtyard-colonnade.jpg',
    publicUrl: '/src/assets/images/persian_blue_archival_dome_1794840012968.jpg',
    size: 184320,
  },
  {
    relativePath: '05-Monastic-Scriptoria/attachments/02-stoneware-vessels.jpg',
    name: '02-stoneware-vessels.jpg',
    publicUrl: '/src/assets/images/persian_cobalt_ceramics_studio_1794840013944.jpg',
    size: 162400,
  },
  {
    relativePath: '05-Monastic-Scriptoria/attachments/03-botanical-herbarium.jpg',
    name: '03-botanical-herbarium.jpg',
    publicUrl: '/src/assets/images/lapis_lazuli_manuscript_folio_1794840017369.jpg',
    size: 195100,
  },
  {
    relativePath: '05-Monastic-Scriptoria/attachments/04-monograph-spread.jpg',
    name: '04-monograph-spread.jpg',
    publicUrl: '/src/assets/images/cool_editorial_library_archive_1794840018426.jpg',
    size: 178900,
  },
  {
    relativePath: '05-Monastic-Scriptoria/attachments/05-cedar-reading-alcove.jpg',
    name: '05-cedar-reading-alcove.jpg',
    publicUrl: '/src/assets/images/persian_blue_archival_dome_1794840012968.jpg',
    size: 159200,
  },
  {
    relativePath: '05-Monastic-Scriptoria/attachments/06-limestone-shadow-study.jpg',
    name: '06-limestone-shadow-study.jpg',
    publicUrl: '/src/assets/images/persian_cobalt_ceramics_studio_1794840013944.jpg',
    size: 184320,
  },
];

export const ObsidianImportModal: React.FC<ObsidianImportModalProps> = ({
  isOpen,
  onClose,
  onImportComplete,
}) => {
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [folderName, setFolderName] = useState<string>('');
  const [stagedFiles, setStagedFiles] = useState<StagedFolderFile[]>([]);
  const [isImporting, setIsImporting] = useState(false);
  const [importLog, setImportLog] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const readFileAsText = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = reject;
      reader.readAsText(file);
    });

  const handleFolderSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    setError(null);
    setImportLog([]);

    const collected: StagedFolderFile[] = [];
    let detectedFolder = 'Obsidian-Vault-Import';

    for (let i = 0; i < fileList.length; i++) {
      const f = fileList[i] as File & { webkitRelativePath?: string };
      const relPath = f.webkitRelativePath || f.name;
      if (i === 0 && relPath.includes('/')) {
        detectedFolder = relPath.split('/')[0];
      }
      const pathParts = relPath.split('/');
      if (pathParts.some((part: string) => part.startsWith('.'))) continue;

      const isMd = /\.(md|markdown)$/i.test(f.name);
      const isMedia =
        /\.(png|jpe?g|webp|gif|svg|avif|bmp|ico|tiff?|mp4|webm|mov|m4v|ogv|mkv|avi|mp3|wav|ogg|m4a|flac|pdf)$/i.test(
          f.name
        ) ||
        f.type.startsWith('image/') ||
        f.type.startsWith('video/') ||
        f.type.startsWith('audio/');

      if (!isMd && !isMedia) continue;

      if (isMd) {
        const textContent = await readFileAsText(f);
        collected.push({
          relativePath: relPath,
          name: f.name,
          size: f.size,
          mimeType: 'text/markdown',
          isMarkdown: true,
          textContent,
        });
      } else if (isMedia) {
        collected.push({
          relativePath: relPath,
          name: f.name,
          size: f.size,
          mimeType: inferMimeTypeFromName(f.name, f.type),
          isMarkdown: false,
          fileObject: f,
        });
      }
    }

    if (!collected.some((c) => c.isMarkdown)) {
      setError(t('obsidian.error_no_md'));
      return;
    }

    setFolderName(detectedFolder);
    setStagedFiles(collected);
  };

  const handleLoadSampleVault = () => {
    setError(null);
    setFolderName('05-Monastic-Scriptoria');
    setImportLog([]);
    const sampleMd = buildSampleObsidianMarkdown();
    setStagedFiles([
      {
        relativePath: '05-Monastic-Scriptoria/Monastic Scriptoria & Light.md',
        name: 'Monastic Scriptoria & Light.md',
        size: sampleMd.length,
        mimeType: 'text/markdown',
        isMarkdown: true,
        textContent: sampleMd,
      },
      ...SAMPLE_VAULT_ATTACHMENTS.map((att) => ({
        relativePath: att.relativePath,
        name: att.name,
        size: att.size,
        mimeType: 'image/jpeg',
        isMarkdown: false,
        publicUrl: att.publicUrl,
      })),
    ]);
  };

  const executeObsidianImport = async () => {
    const mdFile = stagedFiles.find((f) => f.isMarkdown);
    if (!mdFile || !mdFile.textContent) {
      setError(t('obsidian.error_select_first'));
      return;
    }

    setIsImporting(true);
    setError(null);
    const logs: string[] = [];

    try {
      const mediaFiles = stagedFiles.filter((f) => !f.isMarkdown);
      const resolvedAttachments: ResolvedAttachment[] = [];
      const mediaAssetLinks: {
        mediaAssetId?: string;
        url: string;
        usageContext: string;
        caption?: string;
      }[] = [];

      for (const media of mediaFiles) {
        if (media.fileObject) {
          const uploaded = await uploadMediaFileToMinio(media.fileObject, {
            usageContext: 'obsidian-import',
          });
          if (uploaded && uploaded.asset) {
            const relWithoutRoot = media.relativePath.includes('/')
              ? media.relativePath.split('/').slice(1).join('/')
              : media.relativePath;
            resolvedAttachments.push({
              originalPath: relWithoutRoot,
              basename: media.name,
              url: uploaded.asset.publicUrl,
              mediaAssetId: uploaded.asset.id,
              sha256Hash: uploaded.asset.sha256Hash,
              mimeType: uploaded.asset.mimeType,
            });
            mediaAssetLinks.push({
              mediaAssetId: uploaded.asset.id,
              url: uploaded.asset.publicUrl,
              usageContext: 'obsidian-import',
              caption: media.name,
            });
            logs.push(
              uploaded.deduplicated
                ? t('obsidian.log_dedup', { name: media.name })
                : t('obsidian.log_stored', { name: media.name, size: formatBytes(media.size) })
            );
            setImportLog([...logs]);
          }
        } else if (media.publicUrl) {
          const relWithoutRoot = media.relativePath.includes('/')
            ? media.relativePath.split('/').slice(1).join('/')
            : media.relativePath;
          resolvedAttachments.push({
            originalPath: relWithoutRoot,
            basename: media.name,
            url: media.publicUrl,
            mimeType: media.mimeType,
          });
          mediaAssetLinks.push({
            url: media.publicUrl,
            usageContext: 'media-group',
            caption: media.name,
          });
          logs.push(t('obsidian.log_linked', { name: media.name }));
        }
      }

      setImportLog([...logs]);

      const parsed = parseObsidianMarkdown(
        mdFile.textContent,
        mdFile.name,
        resolvedAttachments
      );

      const abstractVal =
        typeof parsed.frontmatter.abstract === 'string'
          ? parsed.frontmatter.abstract
          : typeof parsed.frontmatter.description === 'string'
          ? parsed.frontmatter.description
          : t('obsidian.default_abstract', {
              folder: folderName,
              count: mediaFiles.length,
            });

      const typeVal =
        typeof parsed.frontmatter.type === 'string'
          ? parsed.frontmatter.type
          : parsed.tags[0] || t('app.new_post.default_type');

      const subSubtitleVal =
        typeof parsed.frontmatter.subSubtitle === 'string'
          ? parsed.frontmatter.subSubtitle
          : typeof parsed.frontmatter['sub-subtitle'] === 'string'
          ? parsed.frontmatter['sub-subtitle']
          : typeof parsed.frontmatter.sub_subtitle === 'string'
          ? parsed.frontmatter.sub_subtitle
          : '';

      const fieldsPayload: Record<string, string | number | null | undefined> = {
        subtitle:
          typeof parsed.frontmatter.subtitle === 'string' ? parsed.frontmatter.subtitle : '',
        type: typeVal,
        subSubtitle: subSubtitleVal,
        abstract: abstractVal,
        description: abstractVal,
        resources:
          typeof parsed.frontmatter.resources === 'string'
            ? parsed.frontmatter.resources
            : Array.isArray(parsed.frontmatter.resources)
            ? parsed.frontmatter.resources.join(' • ')
            : '',
      };

      for (const [k, v] of Object.entries(parsed.frontmatter)) {
        if (
          k === 'title' ||
          k === 'tags' ||
          k === 'cover' ||
          k === 'sub-subtitle' ||
          k === 'sub_subtitle'
        ) {
          continue;
        }
        if (!Array.isArray(v)) {
          fieldsPayload[k] = v;
        }
      }
      for (const [k, v] of Object.entries(parsed.inlineProperties)) {
        fieldsPayload[k] = v;
      }

      const mergedTags = Array.from(
        new Set([
          ...(typeVal ? [typeVal] : []),
          ...(parsed.tags.length > 0 ? parsed.tags : [t('obsidian.sample.tag2')]),
        ])
      );

      const createRes = await apiFetch('/api/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: parsed.title,
          coverImage: parsed.coverImage,
          status: 'RELEASED',
          direction: parsed.direction,
          justifyParagraphs: true,
          contentBlocks: parsed.blocks,
          rawMarkdown: mdFile.textContent,
          obsidianFolder: folderName,
          fields: fieldsPayload,
          tags: mergedTags,
          mediaAssetLinks,
        }),
      });

      if (!createRes.ok) {
        const errData = await createRes.json();
        throw new Error(errData.error || t('obsidian.error_save'));
      }

      const { post } = await createRes.json();
      onImportComplete(post);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('obsidian.error_save'));
    } finally {
      setIsImporting(false);
    }
  };

  const mdCount = stagedFiles.filter((f) => f.isMarkdown).length;
  const attachmentCount = stagedFiles.filter((f) => !f.isMarkdown).length;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl p-0">
        <DialogHeader>
          <DialogTitle>{t('obsidian.modal.title')}</DialogTitle>
          <DialogDescription>{t('obsidian.modal.subtitle')}</DialogDescription>
        </DialogHeader>

        {/* Modal Body */}
        <div className="p-5 sm:p-6 space-y-5 max-h-[72vh] overflow-y-auto">
          <input
            ref={folderInputRef}
            type="file"
            multiple
            // @ts-expect-error webkitdirectory is standard across modern browsers for folder upload
            webkitdirectory=""
            directory=""
            onChange={handleFolderSelect}
            className="hidden"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => folderInputRef.current?.click()}
              className="flex flex-col items-start p-4 rounded-xl border border-dashed border-[var(--primary)]/40 dark:border-[var(--primary)]/40 bg-surface/70 hover:bg-surface transition-colors text-right cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--primary)] dark:text-[var(--primary)] mb-1">
                <FolderUp className="w-4 h-4" />
                <span>{t('obsidian.select_folder_btn')}</span>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {t('obsidian.select_folder_desc')}
              </p>
            </button>

            <button
              type="button"
              onClick={handleLoadSampleVault}
              className="flex flex-col items-start p-4 rounded-xl border border-border bg-surface/70 hover:border-[var(--primary)] dark:hover:border-[var(--primary)] transition-colors text-right cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-foreground mb-1">
                <Sparkles className="w-4 h-4 text-[var(--tertiary)] dark:text-[var(--tertiary)]" />
                <span>{t('obsidian.load_sample_btn')}</span>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {t('obsidian.load_sample_desc')}
              </p>
            </button>
          </div>

          {stagedFiles.length > 0 && (
            <div className="rounded-xl border border-border bg-surface/60 p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-border pb-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                  <HardDrive className="w-3.5 h-3.5 text-[var(--primary)] dark:text-[var(--primary)]" />
                  <span>{t('obsidian.folder_label', { name: folderName })}</span>
                </div>
                <div className="text-xs text-muted-foreground">
                  {t('obsidian.staged_summary', {
                    md: toPersianDigits(mdCount),
                    media: toPersianDigits(attachmentCount),
                  })}
                </div>
              </div>

              <div className="max-h-40 overflow-y-auto space-y-1.5 pl-1">
                {stagedFiles.map((file, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between text-xs py-1.5 px-2.5 rounded-lg bg-card border border-border"
                  >
                    <div className="flex items-center gap-2 truncate">
                      {file.isMarkdown ? (
                        <FileText className="w-3.5 h-3.5 text-[var(--primary)] dark:text-[var(--primary)] shrink-0" />
                      ) : isVideoMedia(file.name, file.mimeType) ? (
                        <Film className="w-3.5 h-3.5 text-[var(--primary)] dark:text-[var(--primary)] shrink-0" />
                      ) : (
                        <ImageIcon className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                      )}
                      <span className="truncate text-foreground" dir="ltr">
                        {file.relativePath}
                      </span>
                    </div>
                    <span className="text-[11px] text-muted-foreground shrink-0 mr-2">
                      {formatBytes(file.size)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {importLog.length > 0 && (
            <div className="p-3 rounded-lg border border-emerald-600/30 bg-emerald-500/10 text-xs space-y-1">
              {importLog.map((line, idx) => (
                <div key={idx} className="flex items-center gap-1.5 text-emerald-800 dark:text-emerald-300">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{line}</span>
                </div>
              ))}
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg border border-destructive/30 bg-destructive/10 text-xs text-destructive dark:text-[var(--error)]">
              {error}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={stagedFiles.length === 0 || isImporting}
            onClick={executeObsidianImport}
          >
            {isImporting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>{t('obsidian.importing_btn')}</span>
              </>
            ) : (
              <>
                <FolderUp className="w-3.5 h-3.5" />
                <span>{t('obsidian.import_open_btn')}</span>
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
